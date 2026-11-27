import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  CreateAllergyInput,
  CreateVisitInput,
  CreateVitalsInput,
  RecordClinicQuery,
  UpdateVisitInput,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { RecordAccessService, type RecordAccess } from './record-access.service';
import { markAudit, openText, sealText } from './record-helpers';

const visitInclude = {
  clinic: { select: { id: true, name: true } },
  doctor: { select: { id: true, name: true } },
} satisfies Prisma.VisitInclude;
type VisitRow = Prisma.VisitGetPayload<{ include: typeof visitInclude }>;

const vitalInclude = { recordedBy: { select: { name: true } }, clinic: { select: { name: true } } } satisfies Prisma.VitalInclude;
type VitalRow = Prisma.VitalGetPayload<{ include: typeof vitalInclude }>;

const allergyInclude = { recordedBy: { select: { name: true } }, clinic: { select: { name: true } } } satisfies Prisma.AllergyInclude;
type AllergyRow = Prisma.AllergyGetPayload<{ include: typeof allergyInclude }>;

export function presentVisit(row: VisitRow, access: RecordAccess) {
  return {
    id: row.id,
    clinicId: row.clinicId,
    clinicName: row.clinic.name,
    recordId: row.recordId,
    doctorId: row.doctorId,
    doctorName: row.doctor.name,
    appointmentId: row.appointmentId,
    visitedAt: row.visitedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    // Patients see that a visit happened. The clinical text stays with the clinic.
    ...(access.canSeeClinicalText
      ? { chiefComplaint: openText(row.chiefComplaintEncrypted), notes: openText(row.notesEncrypted) }
      : {}),
  };
}

export function presentVital(row: VitalRow) {
  return {
    id: row.id,
    clinicId: row.clinicId,
    clinicName: row.clinic.name,
    visitId: row.visitId,
    recordedAt: row.recordedAt.toISOString(),
    recordedByName: row.recordedBy.name,
    heightCm: row.heightCm,
    weightKg: row.weightKg,
    temperatureC: row.temperatureC,
    pulseBpm: row.pulseBpm,
    systolic: row.systolic,
    diastolic: row.diastolic,
    spo2: row.spo2,
    respiratoryRate: row.respiratoryRate,
  };
}

export function presentAllergy(row: AllergyRow) {
  return {
    id: row.id,
    clinicId: row.clinicId,
    clinicName: row.clinic.name,
    substance: openText(row.substanceEncrypted),
    reaction: openText(row.reactionEncrypted) || null,
    severity: row.severity,
    recordedByName: row.recordedBy.name,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}

const LIST_LIMIT = 200;

@Injectable()
export class ClinicalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RecordAccessService,
    private readonly scope: ClinicScopeService,
  ) {}

  // Vitals

  async listVitals(actor: AuthenticatedUser, recordId: string, query: RecordClinicQuery, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    const rows = await this.prisma.vital.findMany({
      where: { recordId: record.id, clinicId: this.access.clinicWhere(access, query.clinicId) },
      include: vitalInclude,
      orderBy: { recordedAt: 'desc' },
      take: LIST_LIMIT,
    });
    markAudit(meta, actor, { action: 'VITALS_VIEW', entityType: 'PatientRecord', entityId: record.id, clinicId: query.clinicId, read: true });
    return rows.map(presentVital);
  }

  async addVitals(actor: AuthenticatedUser, recordId: string, dto: CreateVitalsInput, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    this.access.requireEdit(access);
    await this.scope.assertCanAccess(actor, dto.clinicId);
    if (dto.visitId) await this.requireVisit(record.id, dto.clinicId, dto.visitId);
    const created = await this.prisma.vital.create({
      data: {
        clinicId: dto.clinicId,
        recordId: record.id,
        visitId: dto.visitId ?? null,
        recordedById: actor.id,
        heightCm: dto.heightCm,
        weightKg: dto.weightKg,
        temperatureC: dto.temperatureC,
        pulseBpm: dto.pulseBpm,
        systolic: dto.systolic,
        diastolic: dto.diastolic,
        spo2: dto.spo2,
        respiratoryRate: dto.respiratoryRate,
      },
      include: vitalInclude,
    });
    markAudit(meta, actor, { action: 'VITALS_CREATE', entityType: 'Vital', entityId: created.id, clinicId: dto.clinicId });
    return presentVital(created);
  }

  // Allergies

  async listAllergies(actor: AuthenticatedUser, recordId: string, query: RecordClinicQuery, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    const rows = await this.prisma.allergy.findMany({
      where: { recordId: record.id, clinicId: this.access.clinicWhere(access, query.clinicId) },
      include: allergyInclude,
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
    });
    markAudit(meta, actor, { action: 'ALLERGY_VIEW', entityType: 'PatientRecord', entityId: record.id, clinicId: query.clinicId, read: true });
    return rows.map(presentAllergy);
  }

  async addAllergy(actor: AuthenticatedUser, recordId: string, dto: CreateAllergyInput, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    this.access.requireEdit(access);
    await this.scope.assertCanAccess(actor, dto.clinicId);
    const created = await this.prisma.allergy.create({
      data: {
        clinicId: dto.clinicId,
        recordId: record.id,
        substanceEncrypted: sealText(dto.substance) as string,
        reactionEncrypted: sealText(dto.reaction),
        severity: dto.severity,
        recordedById: actor.id,
      },
      include: allergyInclude,
    });
    markAudit(meta, actor, { action: 'ALLERGY_CREATE', entityType: 'Allergy', entityId: created.id, clinicId: dto.clinicId });
    return presentAllergy(created);
  }

  async resolveAllergy(actor: AuthenticatedUser, recordId: string, allergyId: string, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    this.access.requireEdit(access);
    const allergy = await this.prisma.allergy.findFirst({ where: { id: allergyId, recordId: record.id } });
    if (!allergy || !this.access.inScope(access, allergy.clinicId)) {
      throw new NotFoundException({ message: 'Allergy not found', code: 'ALLERGY_NOT_FOUND' });
    }
    const updated = await this.prisma.allergy.update({
      where: { id: allergy.id },
      data: { resolvedAt: allergy.resolvedAt ?? new Date() },
      include: allergyInclude,
    });
    markAudit(meta, actor, { action: 'ALLERGY_RESOLVE', entityType: 'Allergy', entityId: allergy.id, clinicId: allergy.clinicId });
    return presentAllergy(updated);
  }

  // Visits

  async listVisits(actor: AuthenticatedUser, recordId: string, query: RecordClinicQuery, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    const rows = await this.prisma.visit.findMany({
      where: { recordId: record.id, clinicId: this.access.clinicWhere(access, query.clinicId) },
      include: visitInclude,
      orderBy: { visitedAt: 'desc' },
      take: LIST_LIMIT,
    });
    markAudit(meta, actor, { action: 'VISIT_LIST_VIEW', entityType: 'PatientRecord', entityId: record.id, clinicId: query.clinicId, read: true });
    return rows.map((row) => presentVisit(row, access));
  }

  async createVisit(actor: AuthenticatedUser, recordId: string, dto: CreateVisitInput, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    this.access.requireClinicalWrite(access);
    await this.scope.assertCanAccess(actor, dto.clinicId);
    if (dto.appointmentId) {
      const appointment = await this.prisma.appointment.findFirst({
        where: { id: dto.appointmentId, clinicId: dto.clinicId, recordId: record.id, status: 'BOOKED' },
        select: { id: true },
      });
      if (!appointment) {
        throw new BadRequestException({ message: 'That appointment does not belong to this patient and clinic', code: 'APPOINTMENT_MISMATCH' });
      }
    }
    try {
      const created = await this.prisma.visit.create({
        data: {
          clinicId: dto.clinicId,
          recordId: record.id,
          doctorId: actor.id,
          appointmentId: dto.appointmentId ?? null,
          chiefComplaintEncrypted: sealText(dto.chiefComplaint),
          notesEncrypted: sealText(dto.notes),
        },
        include: visitInclude,
      });
      markAudit(meta, actor, { action: 'VISIT_CREATE', entityType: 'Visit', entityId: created.id, clinicId: dto.clinicId });
      return presentVisit(created, access);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ message: 'A visit is already recorded for this appointment', code: 'VISIT_EXISTS' });
      }
      throw error;
    }
  }

  async getVisit(actor: AuthenticatedUser, visitId: string, meta: RequestMeta) {
    const { visit, access } = await this.loadVisit(actor, visitId);
    this.access.requireClinicalText(access);
    markAudit(meta, actor, { action: 'VISIT_VIEW', entityType: 'Visit', entityId: visit.id, clinicId: visit.clinicId, read: true });
    return presentVisit(visit, access);
  }

  async updateVisit(actor: AuthenticatedUser, visitId: string, dto: UpdateVisitInput, meta: RequestMeta) {
    const { visit, access } = await this.loadVisit(actor, visitId);
    this.access.requireClinicalWrite(access);
    const updated = await this.prisma.visit.update({
      where: { id: visit.id },
      data: {
        chiefComplaintEncrypted: dto.chiefComplaint === undefined ? undefined : sealText(dto.chiefComplaint),
        notesEncrypted: dto.notes === undefined ? undefined : sealText(dto.notes),
      },
      include: visitInclude,
    });
    markAudit(meta, actor, { action: 'VISIT_UPDATE', entityType: 'Visit', entityId: visit.id, clinicId: visit.clinicId });
    return presentVisit(updated, access);
  }

  /** Loads a visit the caller may see. A visit in another clinic is reported as missing. */
  async loadVisit(actor: AuthenticatedUser, visitId: string): Promise<{ visit: VisitRow; access: RecordAccess }> {
    const visit = await this.prisma.visit.findUnique({ where: { id: visitId }, include: visitInclude });
    if (!visit) throw new NotFoundException({ message: 'Visit not found', code: 'VISIT_NOT_FOUND' });
    const { access } = await this.access.resolve(actor, visit.recordId);
    if (!this.access.inScope(access, visit.clinicId)) {
      throw new NotFoundException({ message: 'Visit not found', code: 'VISIT_NOT_FOUND' });
    }
    return { visit, access };
  }

  private async requireVisit(recordId: string, clinicId: string, visitId: string) {
    const visit = await this.prisma.visit.findFirst({ where: { id: visitId, recordId, clinicId }, select: { id: true } });
    if (!visit) {
      throw new BadRequestException({ message: 'That visit does not belong to this patient and clinic', code: 'VISIT_MISMATCH' });
    }
  }
}
