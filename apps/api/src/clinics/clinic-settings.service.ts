import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  hhmmToMinutes,
  minutesToHhmm,
  normalizeIndianMobile,
  type ClinicPlanInput,
  type SetAvailabilityInput,
  type UpdateClinicProfileInput,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicScopeService } from './clinic-scope.service';
import { readModules } from './clinic-policy.service';

@Injectable()
export class ClinicSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
  ) {}

  async updateProfile(actor: AuthenticatedUser, clinicId: string, dto: UpdateClinicProfileInput, meta: RequestMeta) {
    const clinic = await this.scope.assertCanAccess(actor, clinicId);
    this.assertCanEditProfile(actor, clinic);
    const specialities = dto.specialities
      ? [...new Set(dto.specialities.map((item) => item.trim()).filter(Boolean))]
      : undefined;
    const phone =
      dto.phone === undefined
        ? undefined
        : dto.phone?.trim()
          ? this.requireMobile(dto.phone)
          : null;
    const updated = await this.prisma.clinic.update({
      where: { id: clinicId },
      data: {
        address: dto.address === undefined ? undefined : dto.address?.trim() || null,
        email: dto.email === undefined ? undefined : dto.email?.trim().toLowerCase() || null,
        phone,
        specialities,
        timings: dto.timings === undefined ? undefined : dto.timings === null ? Prisma.JsonNull : dto.timings,
        logoUrl: dto.logoUrl === undefined ? undefined : dto.logoUrl?.trim() || null,
      },
    });
    this.audit(meta, actor, 'CLINIC_PROFILE_UPDATE', updated.id);
    return updated;
  }

  async setSharePrescriptions(actor: AuthenticatedUser, clinicId: string, sharePrescriptions: boolean, meta: RequestMeta) {
    const clinic = await this.scope.assertCanAccess(actor, clinicId);
    this.assertCanEditProfile(actor, clinic);
    const updated = await this.prisma.clinic.update({
      where: { id: clinicId },
      data: { sharePrescriptions },
      select: { id: true, sharePrescriptions: true },
    });
    this.audit(meta, actor, 'CLINIC_SHARE_RX_SET', clinicId);
    return updated;
  }

  /** Only the owning doctor reaches this. Admins and staff are blocked at the controller. */
  async setConsultationFee(actor: AuthenticatedUser, clinicId: string, feePaise: number, meta: RequestMeta) {
    await this.scope.assertCanAccess(actor, clinicId);
    const clinic = await this.prisma.clinic.update({
      where: { id: clinicId },
      data: { consultationFeePaise: feePaise },
    });
    this.audit(meta, actor, 'CLINIC_FEE_SET', clinic.id);
    return { clinicId: clinic.id, consultationFeePaise: clinic.consultationFeePaise };
  }

  async getAvailability(actor: AuthenticatedUser, clinicId: string) {
    const clinic = await this.requireOwner(await this.scope.assertCanAccess(actor, clinicId));
    return { clinicId, doctorId: clinic.ownerId, windows: await this.readWindows(clinic.id, clinic.ownerId) };
  }

  async setAvailability(actor: AuthenticatedUser, clinicId: string, dto: SetAvailabilityInput, meta: RequestMeta) {
    const clinic = await this.requireOwner(await this.scope.assertCanAccess(actor, clinicId));
    this.assertCanEditSchedule(actor, clinic);
    await this.prisma.$transaction([
      this.prisma.doctorAvailability.deleteMany({ where: { clinicId, doctorId: clinic.ownerId } }),
      this.prisma.doctorAvailability.createMany({
        data: dto.windows.map((window) => ({
          clinicId,
          doctorId: clinic.ownerId,
          weekday: window.weekday,
          startMinute: hhmmToMinutes(window.start),
          endMinute: hhmmToMinutes(window.end),
          slotMinutes: window.slotMinutes,
        })),
      }),
    ]);
    this.audit(meta, actor, 'CLINIC_AVAILABILITY_SET', clinicId);
    return { clinicId, doctorId: clinic.ownerId, windows: await this.readWindows(clinicId, clinic.ownerId) };
  }

  /** Public profile for patients choosing where to book. No owner contact details. */
  async bookable() {
    const clinics = await this.prisma.clinic.findMany({
      where: {
        isActive: true,
        ownerId: { not: null },
        availability: { some: {} },
        NOT: { modules: { path: ['appointments'], equals: false } },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        address: true,
        specialities: true,
        timings: true,
        logoUrl: true,
        consultationFeePaise: true,
        owner: { select: { name: true } },
      },
    });
    return clinics.map(({ owner, ...clinic }) => ({ ...clinic, doctorName: owner?.name ?? '' }));
  }

  /** One clinic for the public booking page. Same fields as the bookable list, or not found. */
  async publicCard(clinicId: string) {
    const clinics = await this.bookable();
    const clinic = clinics.find((item) => item.id === clinicId);
    if (!clinic) throw new NotFoundException({ message: 'Clinic not found', code: 'CLINIC_NOT_FOUND' });
    return clinic;
  }

  async setPlan(actor: AuthenticatedUser, clinicId: string, dto: ClinicPlanInput, meta: RequestMeta) {
    await this.scope.assertCanAccess(actor, clinicId);
    const clinic = await this.prisma.clinic.update({
      where: { id: clinicId },
      data: { modules: dto.modules, smsQuota: dto.smsQuota },
      select: { id: true, modules: true, smsQuota: true, smsPeriod: true, smsSent: true },
    });
    this.audit(meta, actor, 'CLINIC_PLAN_SET', clinicId);
    return { clinicId: clinic.id, modules: readModules(clinic.modules), smsQuota: clinic.smsQuota, smsPeriod: clinic.smsPeriod, smsSent: clinic.smsSent };
  }

  private assertCanEditProfile(
    actor: AuthenticatedUser,
    clinic: { ownerId: string | null; managerId: string | null },
  ) {
    if (actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN') return;
    if (actor.role === 'DOCTOR' && clinic.ownerId === actor.id) return;
    if (actor.role === 'STAFF' && actor.isClinicManager && clinic.managerId === actor.id) return;
    throw new ForbiddenException({ message: 'You cannot edit this clinic profile', code: 'ROLE_FORBIDDEN' });
  }

  private assertCanEditSchedule(
    actor: AuthenticatedUser,
    clinic: { ownerId: string | null; managerId: string | null },
  ) {
    if (actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN') return;
    if (actor.role === 'DOCTOR' && clinic.ownerId === actor.id) return;
    if (actor.role === 'STAFF' && actor.isClinicManager && clinic.managerId === actor.id) return;
    throw new ForbiddenException({ message: 'You cannot change this clinic schedule', code: 'ROLE_FORBIDDEN' });
  }

  private requireOwner<T extends { ownerId: string | null }>(clinic: T): T & { ownerId: string } {
    if (!clinic.ownerId) {
      throw new BadRequestException({
        message: 'This clinic does not have an approved doctor yet',
        code: 'DOCTOR_NOT_ASSIGNED',
      });
    }
    return clinic as T & { ownerId: string };
  }

  private async readWindows(clinicId: string, doctorId: string) {
    const rows = await this.prisma.doctorAvailability.findMany({
      where: { clinicId, doctorId },
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      weekday: row.weekday,
      start: minutesToHhmm(row.startMinute),
      end: minutesToHhmm(row.endMinute),
      slotMinutes: row.slotMinutes,
    }));
  }

  private requireMobile(input: string) {
    const mobile = normalizeIndianMobile(input);
    if (!mobile) throw new BadRequestException({ message: 'Enter a valid Indian mobile number', code: 'INVALID_MOBILE' });
    return mobile;
  }

  private audit(meta: RequestMeta, actor: AuthenticatedUser, action: string, clinicId: string) {
    meta.hint.action = action;
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'Clinic';
    meta.hint.entityId = clinicId;
    meta.hint.clinicId = clinicId;
  }
}
