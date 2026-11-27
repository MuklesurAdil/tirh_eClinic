import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PERMISSIONS, type RoleName } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

const recordInclude = {
  account: { select: { id: true, name: true, mobile: true, gender: true, dateOfBirth: true, ageYears: true } },
} satisfies Prisma.PatientRecordInclude;

export type RecordWithAccount = Prisma.PatientRecordGetPayload<{ include: typeof recordInclude }>;

/** What the caller may do with one patient record. Computed once per request. */
export type RecordAccess = {
  role: RoleName;
  canEdit: boolean;
  canWriteClinical: boolean;
  /** Visit notes and case-form answers. Patients never see them. */
  canSeeClinicalText: boolean;
  /** Clinics whose rows the caller may read. Null means no clinic restriction. */
  clinicIds: string[] | null;
};

export type ResolvedRecord = { record: RecordWithAccount; access: RecordAccess };

/**
 * The single place that decides who may open a patient record and which
 * clinics' rows they see. Every records endpoint goes through it.
 */
@Injectable()
export class RecordAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(actor: AuthenticatedUser, recordId: string): Promise<ResolvedRecord> {
    const record = await this.prisma.patientRecord.findFirst({
      where: { id: recordId, isActive: true },
      include: recordInclude,
    });
    if (!record || (actor.role === 'PATIENT' && record.accountId !== actor.id)) {
      throw new NotFoundException({ message: 'Record not found', code: 'RECORD_NOT_FOUND' });
    }
    return { record, access: await this.accessFor(actor) };
  }

  async accessFor(actor: AuthenticatedUser): Promise<RecordAccess> {
    switch (actor.role) {
      case 'PATIENT':
        return { role: actor.role, canEdit: false, canWriteClinical: false, canSeeClinicalText: false, clinicIds: null };
      case 'SUPER_ADMIN':
      case 'ADMIN':
        return { role: actor.role, canEdit: false, canWriteClinical: false, canSeeClinicalText: true, clinicIds: null };
      case 'DOCTOR': {
        const owned = await this.prisma.clinic.findMany({ where: { ownerId: actor.id }, select: { id: true } });
        return {
          role: actor.role,
          canEdit: true,
          canWriteClinical: true,
          canSeeClinicalText: true,
          clinicIds: owned.map((clinic) => clinic.id),
        };
      }
      case 'STAFF': {
        const canEdit = actor.permissions.includes(PERMISSIONS.RECORDS_EDIT);
        const canView = canEdit || actor.permissions.includes(PERMISSIONS.RECORDS_VIEW);
        if (!canView) {
          throw new ForbiddenException({
            message: 'The doctor has not given you access to patient records',
            code: 'RECORDS_NOT_DELEGATED',
          });
        }
        const memberships = await this.prisma.clinicMember.findMany({
          where: { userId: actor.id },
          select: { clinicId: true },
        });
        return {
          role: actor.role,
          canEdit,
          canWriteClinical: false,
          canSeeClinicalText: true,
          clinicIds: memberships.map((member) => member.clinicId),
        };
      }
    }
  }

  requireEdit(access: RecordAccess): void {
    if (access.canEdit) return;
    throw new ForbiddenException(
      access.role === 'STAFF'
        ? { message: 'The doctor has not let you edit patient records', code: 'RECORDS_NOT_DELEGATED' }
        : { message: 'You cannot change this record', code: 'RECORDS_READ_ONLY' },
    );
  }

  requireClinicalWrite(access: RecordAccess): void {
    if (access.canWriteClinical) return;
    throw new ForbiddenException({
      message: access.role === 'STAFF' ? 'Only the doctor can write visit notes and case forms' : 'You cannot change this record',
      code: access.role === 'STAFF' ? 'DOCTOR_ONLY' : 'RECORDS_READ_ONLY',
    });
  }

  requireClinicalText(access: RecordAccess): void {
    if (access.canSeeClinicalText) return;
    throw new ForbiddenException({ message: 'You cannot read clinical notes', code: 'RECORDS_READ_ONLY' });
  }

  /** The caller's clinics as a Prisma filter for a clinicId column, narrowed by an optional request. */
  clinicWhere(access: RecordAccess, requested?: string): Prisma.StringFilter | string | undefined {
    if (requested) {
      if (access.clinicIds && !access.clinicIds.includes(requested)) {
        throw new ForbiddenException({ message: 'You cannot access this clinic', code: 'CROSS_CLINIC' });
      }
      return requested;
    }
    return access.clinicIds ? { in: access.clinicIds } : undefined;
  }

  /** A row outside the caller's clinics is reported as missing, not forbidden. */
  inScope(access: RecordAccess, clinicId: string): boolean {
    return !access.clinicIds || access.clinicIds.includes(clinicId);
  }
}
