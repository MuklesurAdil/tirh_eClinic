import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CLINIC_TIME_ZONE,
  addDaysToDate,
  istToUtc,
  normalizeIndianMobile,
  todayInIst,
  utcToIst,
  type BookAppointmentInput,
  type ListAppointmentsQuery,
  type SlotsQuery,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import { readModules } from '../clinics/clinic-policy.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { RecordsService } from '../records/records.service';
import { AppointmentNotifier } from './appointment-notifier';
import {
  MAX_BOOKING_DAYS_AHEAD,
  findSlot,
  generateSlotsForDate,
  overlaps,
  type AvailabilityWindow,
  type Slot,
} from './slots';

type ClinicRow = { id: string; name: string; ownerId: string; isActive: boolean };

const appointmentInclude = {
  clinic: { select: { id: true, name: true, ownerId: true, isActive: true } },
  patient: { select: { id: true, name: true, mobile: true } },
  record: { select: { id: true, kind: true, name: true } },
  visit: { select: { id: true } },
} satisfies Prisma.AppointmentInclude;

type AppointmentRow = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;

const MAX_LIST_DAYS = 93;

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
    private readonly notifier: AppointmentNotifier,
    private readonly records: RecordsService,
  ) {}

  async slots(actor: AuthenticatedUser, query: SlotsQuery) {
    return this.buildSlots(await this.clinicForBooking(actor, query.clinicId), query.date);
  }

  /** Slots for the embeddable booking page. Hidden when the clinic is inactive or appointments are off. */
  async publicSlots(clinicId: string, date: string) {
    const clinic = await this.prisma.clinic.findFirst({
      where: { id: clinicId, isActive: true },
      select: { id: true, name: true, ownerId: true, isActive: true, modules: true },
    });
    if (!clinic || !clinic.ownerId || !readModules(clinic.modules).appointments) {
      throw new NotFoundException({ message: 'Clinic not found', code: 'CLINIC_NOT_FOUND' });
    }
    return this.buildSlots({ ...clinic, ownerId: clinic.ownerId }, date);
  }

  private async buildSlots(clinic: ClinicRow, date: string) {
    const windows = await this.windowsFor(clinic);
    const now = new Date();
    const latest = new Date(now.getTime() + MAX_BOOKING_DAYS_AHEAD * 24 * 60 * 60 * 1000);
    const generated = generateSlotsForDate(date, windows).filter(
      (slot) => slot.startsAt > now && slot.startsAt <= latest,
    );

    let taken: Slot[] = [];
    if (generated.length > 0) {
      taken = await this.prisma.appointment.findMany({
        where: {
          doctorId: clinic.ownerId,
          status: 'BOOKED',
          startsAt: { lt: generated[generated.length - 1].endsAt },
          endsAt: { gt: generated[0].startsAt },
        },
        select: { startsAt: true, endsAt: true },
      });
    }

    return {
      clinicId: clinic.id,
      date,
      timeZone: CLINIC_TIME_ZONE,
      slots: generated.map((slot) => ({
        startsAt: slot.startsAt.toISOString(),
        endsAt: slot.endsAt.toISOString(),
        available: !taken.some((other) => overlaps(slot, other)),
      })),
    };
  }

  async list(actor: AuthenticatedUser, query: ListAppointmentsQuery, meta: RequestMeta) {
    const from = query.from ?? todayInIst();
    const to = query.to ?? addDaysToDate(from, 30);
    if (to < from || addDaysToDate(from, MAX_LIST_DAYS) < to) {
      throw new BadRequestException({ message: 'Choose a date range of up to three months', code: 'INVALID_RANGE' });
    }

    const where: Prisma.AppointmentWhereInput = {
      startsAt: { gte: istToUtc(from, 0), lt: istToUtc(addDaysToDate(to, 1), 0) },
      status: query.status,
    };
    if (actor.role === 'PATIENT') {
      where.patientId = actor.id;
      where.clinicId = query.clinicId;
    } else {
      if (query.clinicId) await this.scope.assertCanAccess(actor, query.clinicId);
      where.clinic = this.scope.whereFor(actor);
      where.clinicId = query.clinicId;
    }

    await this.expireMissed(where);

    const rows = await this.prisma.appointment.findMany({
      where,
      include: appointmentInclude,
      orderBy: { startsAt: 'asc' },
      take: 500,
    });

    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      meta.hint.read = true;
      meta.hint.action = 'APPOINTMENT_LIST_VIEW';
      meta.hint.actorId = actor.id;
      meta.hint.entityType = 'Appointment';
      meta.hint.clinicId = query.clinicId ?? null;
    }
    return rows.map((row) => this.present(row));
  }

  /**
   * Marks BOOKED appointments from a previous IST day as NO_SHOW.
   * Same-day bookings stay active so a delayed doctor can still admit the patient.
   */
  async expireMissed(scope: Prisma.AppointmentWhereInput = {}) {
    const startOfTodayIst = istToUtc(todayInIst(), 0);
    await this.prisma.appointment.updateMany({
      where: {
        AND: [scope, { status: 'BOOKED', endsAt: { lt: startOfTodayIst } }],
      },
      data: { status: 'NO_SHOW' },
    });
  }

  async book(actor: AuthenticatedUser, dto: BookAppointmentInput, meta: RequestMeta) {
    const clinic = await this.clinicForBooking(actor, dto.clinicId);
    if (!clinic.isActive) {
      throw new ConflictException({ message: 'This clinic is not taking bookings', code: 'CLINIC_INACTIVE' });
    }
    const patientId = await this.resolvePatient(actor, dto.patientId);
    const recordId = await this.resolveRecord(patientId, dto.recordId);
    const slot = await this.requireBookableSlot(clinic, new Date(dto.startsAt));

    const created = await this.guardSlotConflict(() =>
      this.withDoctorLock(clinic.ownerId, async (tx) => {
        await this.assertFree(tx, clinic.ownerId, { patientId, recordId }, slot);
        return tx.appointment.create({
          data: {
            clinicId: clinic.id,
            doctorId: clinic.ownerId,
            patientId,
            recordId,
            startsAt: slot.startsAt,
            endsAt: slot.endsAt,
            createdById: actor.id,
          },
          include: appointmentInclude,
        });
      }),
    );

    this.audit(meta, actor, 'APPOINTMENT_BOOK', created);
    await this.notifier.booked(created);
    return this.present(created);
  }

  async reschedule(actor: AuthenticatedUser, appointmentId: string, startsAtInput: string, meta: RequestMeta) {
    const current = await this.loadForChange(actor, appointmentId);
    this.assertChangeable(current);
    if (!current.clinic.isActive) {
      throw new ConflictException({ message: 'This clinic is not taking bookings', code: 'CLINIC_INACTIVE' });
    }
    if (!current.clinic.ownerId) {
      throw new BadRequestException({
        message: 'This clinic does not have an approved doctor yet',
        code: 'DOCTOR_NOT_ASSIGNED',
      });
    }
    const ownerId = current.clinic.ownerId;
    const clinicRow: ClinicRow = {
      id: current.clinic.id,
      name: current.clinic.name,
      ownerId,
      isActive: current.clinic.isActive,
    };
    const startsAt = new Date(startsAtInput);
    if (startsAt.getTime() === current.startsAt.getTime()) {
      throw new BadRequestException({ message: 'Choose a different time', code: 'SAME_SLOT' });
    }
    const slot = await this.requireBookableSlot(clinicRow, startsAt);

    const updated = await this.guardSlotConflict(() =>
      this.withDoctorLock(ownerId, async (tx) => {
        await this.assertFree(
          tx,
          ownerId,
          { patientId: current.patientId, recordId: current.recordId },
          slot,
          current.id,
        );
        return tx.appointment.update({
          where: { id: current.id },
          data: {
            doctorId: ownerId,
            startsAt: slot.startsAt,
            endsAt: slot.endsAt,
            reminderSentAt: null,
          },
          include: appointmentInclude,
        });
      }),
    );

    this.audit(meta, actor, 'APPOINTMENT_RESCHEDULE', updated);
    await this.notifier.rescheduled(updated);
    return this.present(updated);
  }

  async cancel(actor: AuthenticatedUser, appointmentId: string, meta: RequestMeta) {
    const current = await this.loadForChange(actor, appointmentId);
    this.assertChangeable(current);
    const result = await this.prisma.appointment.updateMany({
      where: { id: current.id, status: 'BOOKED' },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: actor.id },
    });
    if (result.count !== 1) {
      throw new ConflictException({ message: 'This appointment is no longer booked', code: 'NOT_BOOKED' });
    }
    const cancelled = await this.prisma.appointment.findUniqueOrThrow({
      where: { id: current.id },
      include: appointmentInclude,
    });
    this.audit(meta, actor, 'APPOINTMENT_CANCEL', cancelled);
    await this.notifier.cancelled(cancelled);
    return this.present(cancelled);
  }

  async lookupPatient(actor: AuthenticatedUser, mobileInput: string, meta: RequestMeta) {
    const mobile = normalizeIndianMobile(mobileInput);
    const patient = mobile
      ? await this.prisma.user.findFirst({
          where: { mobile, isActive: true, role: { name: 'PATIENT' } },
          select: { id: true, name: true, mobile: true },
        })
      : null;
    if (!patient) {
      throw new NotFoundException({ message: 'No patient account uses this number', code: 'PATIENT_NOT_FOUND' });
    }
    meta.hint.read = true;
    meta.hint.action = 'PATIENT_LOOKUP';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = patient.id;
    return { ...patient, records: await this.records.listForAccount(patient.id) };
  }

  private present(row: AppointmentRow) {
    return {
      id: row.id,
      clinicId: row.clinicId,
      clinicName: row.clinic.name,
      doctorId: row.doctorId,
      patient: row.patient,
      record: {
        id: row.record?.id ?? null,
        kind: row.record?.kind ?? 'SELF',
        name: row.record?.kind === 'DEPENDENT' ? row.record.name ?? row.patient.name : row.patient.name,
      },
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      status: row.status,
      visitId: row.visit?.id ?? null,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    };
  }

  private audit(meta: RequestMeta, actor: AuthenticatedUser, action: string, row: AppointmentRow) {
    meta.hint.action = action;
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'Appointment';
    meta.hint.entityId = row.id;
    meta.hint.clinicId = row.clinicId;
  }

  /** Patients may book any active clinic. Everyone else is limited to their own clinics. */
  private async clinicForBooking(actor: AuthenticatedUser, clinicId: string): Promise<ClinicRow> {
    const clinic =
      actor.role === 'PATIENT'
        ? await this.prisma.clinic.findFirst({ where: { id: clinicId, isActive: true } })
        : await this.scope.assertCanAccess(actor, clinicId);
    if (!clinic) throw new NotFoundException({ message: 'Clinic not found', code: 'CLINIC_NOT_FOUND' });
    if (!clinic.ownerId) {
      throw new BadRequestException({
        message: 'This clinic does not have an approved doctor yet',
        code: 'DOCTOR_NOT_ASSIGNED',
      });
    }
    return { id: clinic.id, name: clinic.name, ownerId: clinic.ownerId, isActive: clinic.isActive };
  }

  private async resolvePatient(actor: AuthenticatedUser, requestedId?: string): Promise<string> {
    if (actor.role === 'PATIENT') {
      if (requestedId && requestedId !== actor.id) {
        throw new ForbiddenException({ message: 'You can only book for yourself', code: 'PATIENT_SELF_ONLY' });
      }
      return actor.id;
    }
    if (!requestedId) {
      throw new BadRequestException({ message: 'Choose a patient', code: 'PATIENT_REQUIRED' });
    }
    const patient = await this.prisma.user.findFirst({
      where: { id: requestedId, isActive: true, role: { name: 'PATIENT' } },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException({ message: 'Patient not found', code: 'PATIENT_NOT_FOUND' });
    return patient.id;
  }

  /** The family member the visit is for. Defaults to the account holder's own record. */
  private async resolveRecord(accountId: string, requestedId?: string): Promise<string> {
    if (!requestedId) return this.records.ensureSelfRecord(accountId);
    const record = await this.prisma.patientRecord.findFirst({
      where: { id: requestedId, accountId, isActive: true },
      select: { id: true },
    });
    if (!record) throw new NotFoundException({ message: 'Record not found', code: 'RECORD_NOT_FOUND' });
    return record.id;
  }

  private async windowsFor(clinic: ClinicRow): Promise<AvailabilityWindow[]> {
    return this.prisma.doctorAvailability.findMany({
      where: { clinicId: clinic.id, doctorId: clinic.ownerId },
      select: { weekday: true, startMinute: true, endMinute: true, slotMinutes: true },
    });
  }

  private async requireBookableSlot(clinic: ClinicRow, startsAt: Date): Promise<Slot> {
    const slot = findSlot(startsAt, await this.windowsFor(clinic));
    if (!slot) {
      throw new BadRequestException({ message: 'That time is not an available slot', code: 'INVALID_SLOT' });
    }
    const now = Date.now();
    if (slot.startsAt.getTime() <= now) {
      throw new BadRequestException({ message: 'That time has already passed', code: 'SLOT_IN_PAST' });
    }
    if (slot.startsAt.getTime() > now + MAX_BOOKING_DAYS_AHEAD * 24 * 60 * 60 * 1000) {
      throw new BadRequestException({ message: 'That date is too far ahead', code: 'SLOT_TOO_FAR' });
    }
    return slot;
  }

  private async loadForChange(actor: AuthenticatedUser, appointmentId: string): Promise<AppointmentRow> {
    await this.expireMissed({ id: appointmentId });
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: appointmentInclude,
    });
    if (!appointment || (actor.role === 'PATIENT' && appointment.patientId !== actor.id)) {
      throw new NotFoundException({ message: 'Appointment not found', code: 'APPOINTMENT_NOT_FOUND' });
    }
    if (actor.role !== 'PATIENT') await this.scope.assertCanAccess(actor, appointment.clinicId);
    return appointment;
  }

  private assertChangeable(appointment: AppointmentRow) {
    if (appointment.status === 'NO_SHOW') {
      throw new ConflictException({ message: 'This appointment was marked as a no-show', code: 'APPOINTMENT_NO_SHOW' });
    }
    if (appointment.status !== 'BOOKED') {
      throw new ConflictException({ message: 'This appointment is no longer booked', code: 'NOT_BOOKED' });
    }
    // Same-day slots stay changeable even after the clock time passes (doctor delay).
    if (utcToIst(appointment.startsAt).date < todayInIst()) {
      throw new ConflictException({ message: 'This appointment has already passed', code: 'APPOINTMENT_PAST' });
    }
  }

  /**
   * One transaction per doctor at a time. The advisory lock serialises the
   * overlap check, and the partial unique index on appointments is the final
   * database-level guard.
   */
  private withDoctorLock<T>(doctorId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`appointments:${doctorId}`}))`;
      return work(tx);
    });
  }

  private async assertFree(
    tx: Prisma.TransactionClient,
    doctorId: string,
    person: { patientId: string; recordId: string | null },
    slot: Slot,
    ignoreId?: string,
  ) {
    const window = { startsAt: { lt: slot.endsAt }, endsAt: { gt: slot.startsAt } };
    const base = { status: 'BOOKED' as const, id: ignoreId ? { not: ignoreId } : undefined, ...window };
    if (await tx.appointment.findFirst({ where: { ...base, doctorId }, select: { id: true } })) {
      throw new ConflictException({ message: 'That slot has just been taken', code: 'SLOT_TAKEN' });
    }
    // One person cannot be in two places. Family members under one mobile can have separate visits.
    const samePerson = person.recordId ? { recordId: person.recordId } : { patientId: person.patientId };
    if (await tx.appointment.findFirst({ where: { ...base, ...samePerson }, select: { id: true } })) {
      throw new ConflictException({ message: 'This patient already has an appointment at that time', code: 'PATIENT_BUSY' });
    }
  }

  private async guardSlotConflict<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ message: 'That slot has just been taken', code: 'SLOT_TAKEN' });
      }
      throw error;
    }
  }
}
