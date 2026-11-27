import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  MAX_DEPENDENTS,
  type CreateDependentInput,
  type UpdateRecordProfileInput,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { RecordAccessService, type RecordWithAccount } from './record-access.service';
import { linkImportedPatients } from './imported-patient-link';
import { ageInYears, dateString, markAudit } from './record-helpers';

const accountSelect = { id: true, name: true, mobile: true, gender: true, dateOfBirth: true, ageYears: true } as const;

export type PresentedRecord = {
  id: string;
  kind: 'SELF' | 'DEPENDENT';
  name: string;
  relationship: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  ageYears: number | null;
  bloodGroup: string | null;
  /** The account's mobile. Dependents share it. */
  mobile: string | null;
};

export function presentRecord(record: RecordWithAccount): PresentedRecord {
  const own = record.kind === 'SELF';
  const dateOfBirth = dateString(own ? record.account.dateOfBirth : record.dateOfBirth);
  return {
    id: record.id,
    kind: record.kind,
    name: (own ? record.account.name : record.name) ?? record.account.name,
    relationship: record.relationship,
    gender: (own ? record.account.gender : record.gender) ?? null,
    dateOfBirth,
    ageYears: ageInYears(dateOfBirth, own ? record.account.ageYears : null),
    bloodGroup: record.bloodGroup,
    mobile: record.account.mobile,
  };
}

@Injectable()
export class RecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RecordAccessService,
  ) {}

  /** Every patient account has exactly one self record. Created on first use. */
  async ensureSelfRecord(accountId: string): Promise<string> {
    const existing = await this.prisma.patientRecord.findFirst({ where: { accountId, kind: 'SELF' }, select: { id: true } });
    const recordId = existing?.id ?? (await this.createSelfRecord(accountId));
    await linkImportedPatients(this.prisma, accountId, recordId);
    return recordId;
  }

  private async createSelfRecord(accountId: string): Promise<string> {
    try {
      const created = await this.prisma.patientRecord.create({ data: { accountId, kind: 'SELF' }, select: { id: true } });
      return created.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.prisma.patientRecord.findFirstOrThrow({ where: { accountId, kind: 'SELF' }, select: { id: true } });
        return winner.id;
      }
      throw error;
    }
  }

  /** The patient's own record plus dependents, own record first. */
  async listForAccount(accountId: string): Promise<PresentedRecord[]> {
    await this.ensureSelfRecord(accountId);
    const rows = await this.prisma.patientRecord.findMany({
      where: { accountId, isActive: true },
      include: { account: { select: accountSelect } },
      orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
    });
    // SELF sorts before DEPENDENT because of enum order.
    return rows.map(presentRecord);
  }

  async listMine(actor: AuthenticatedUser, meta: RequestMeta) {
    const records = await this.listForAccount(actor.id);
    markAudit(meta, actor, { action: 'RECORD_LIST_VIEW', entityType: 'User', entityId: actor.id, read: true });
    return records;
  }

  async createDependent(actor: AuthenticatedUser, dto: CreateDependentInput, meta: RequestMeta) {
    await this.ensureSelfRecord(actor.id);
    const count = await this.prisma.patientRecord.count({ where: { accountId: actor.id, kind: 'DEPENDENT', isActive: true } });
    if (count >= MAX_DEPENDENTS) {
      throw new ConflictException({ message: `You can add up to ${MAX_DEPENDENTS} family members`, code: 'DEPENDENT_LIMIT' });
    }
    const created = await this.prisma.patientRecord.create({
      data: {
        accountId: actor.id,
        kind: 'DEPENDENT',
        name: dto.name,
        dateOfBirth: new Date(`${dto.dateOfBirth}T00:00:00.000Z`),
        gender: dto.gender,
        relationship: dto.relationship,
        bloodGroup: dto.bloodGroup ?? null,
      },
      include: { account: { select: accountSelect } },
    });
    markAudit(meta, actor, { action: 'RECORD_DEPENDENT_CREATE', entityType: 'PatientRecord', entityId: created.id });
    return presentRecord(created);
  }

  async updateProfile(actor: AuthenticatedUser, recordId: string, dto: UpdateRecordProfileInput, meta: RequestMeta) {
    const { record } = await this.access.resolve(actor, recordId);
    const dateOfBirth = dto.dateOfBirth ? new Date(`${dto.dateOfBirth}T00:00:00.000Z`) : undefined;

    if (record.kind === 'SELF') {
      if (dto.name !== undefined) {
        throw new BadRequestException({ message: 'Your name is changed from your account', code: 'NAME_NOT_EDITABLE' });
      }
      await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: record.accountId },
          data: { dateOfBirth, gender: dto.gender, ...(dateOfBirth ? { ageYears: null } : {}) },
        }),
        this.prisma.patientRecord.update({ where: { id: record.id }, data: { bloodGroup: dto.bloodGroup } }),
      ]);
    } else {
      await this.prisma.patientRecord.update({
        where: { id: record.id },
        data: { name: dto.name, dateOfBirth, gender: dto.gender, bloodGroup: dto.bloodGroup },
      });
    }
    markAudit(meta, actor, { action: 'RECORD_PROFILE_UPDATE', entityType: 'PatientRecord', entityId: record.id });
    const fresh = await this.prisma.patientRecord.findUniqueOrThrow({
      where: { id: record.id },
      include: { account: { select: accountSelect } },
    });
    return presentRecord(fresh);
  }

  /** The record's profile and what the caller may do with it. Clinical rows come from the other endpoints. */
  async get(actor: AuthenticatedUser, recordId: string, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    markAudit(meta, actor, { action: 'RECORD_VIEW', entityType: 'PatientRecord', entityId: record.id, read: true });
    return {
      ...presentRecord(record),
      access: {
        role: access.role,
        canEdit: access.canEdit,
        canWriteClinical: access.canWriteClinical,
        canSeeClinicalText: access.canSeeClinicalText,
      },
    };
  }
}
