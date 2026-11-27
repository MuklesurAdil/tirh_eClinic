import { Injectable } from '@nestjs/common';
import type { TimelineQuery } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { presentAttachment } from './attachments.service';
import { presentAllergy, presentVisit, presentVital } from './clinical.service';
import { RecordAccessService } from './record-access.service';
import { markAudit } from './record-helpers';

export type TimelineEvent = {
  id: string;
  type: 'VISIT' | 'VITALS' | 'ALLERGY' | 'ATTACHMENT' | 'CASE_FORM' | 'PRESCRIPTION';
  at: string;
  clinicId: string;
  clinicName: string;
  data: Record<string, unknown>;
};

/** Everything recorded for one person, newest first, limited to the clinics the caller may see. */
@Injectable()
export class TimelineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RecordAccessService,
  ) {}

  async timeline(actor: AuthenticatedUser, recordId: string, query: TimelineQuery, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    const clinicId = this.access.clinicWhere(access, query.clinicId);
    const before = query.before ? new Date(query.before) : undefined;
    const limit = query.limit;
    // One extra row per source tells us whether there is another page.
    const take = limit + 1;
    const range = (field: string) => (before ? { [field]: { lt: before } } : {});

    const [visits, vitals, allergies, attachments, forms, prescriptions] = await Promise.all([
      this.prisma.visit.findMany({
        where: { recordId: record.id, clinicId, ...range('visitedAt') },
        include: { clinic: { select: { id: true, name: true } }, doctor: { select: { id: true, name: true } } },
        orderBy: { visitedAt: 'desc' },
        take,
      }),
      this.prisma.vital.findMany({
        where: { recordId: record.id, clinicId, ...range('recordedAt') },
        include: { recordedBy: { select: { name: true } }, clinic: { select: { name: true } } },
        orderBy: { recordedAt: 'desc' },
        take,
      }),
      this.prisma.allergy.findMany({
        where: { recordId: record.id, clinicId, ...range('createdAt') },
        include: { recordedBy: { select: { name: true } }, clinic: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.attachment.findMany({
        where: { recordId: record.id, clinicId, status: 'READY', deletedAt: null, ...range('createdAt') },
        include: { clinic: { select: { name: true } }, uploadedBy: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      access.canSeeClinicalText
        ? this.prisma.caseFormSubmission.findMany({
            where: { recordId: record.id, clinicId, ...range('updatedAt') },
            include: {
              clinic: { select: { name: true } },
              template: { select: { name: true } },
              version: { select: { version: true } },
              submittedBy: { select: { name: true } },
            },
            orderBy: { updatedAt: 'desc' },
            take,
          })
        : Promise.resolve([]),
      this.prisma.prescription.findMany({
        where: {
          recordId: record.id,
          clinicId,
          status: 'ISSUED',
          ...range('issuedAt'),
        },
        include: {
          clinic: { select: { name: true } },
          doctor: { select: { name: true } },
          items: { select: { medicineName: true, potency: true }, orderBy: { sortOrder: 'asc' }, take: 8 },
        },
        orderBy: { issuedAt: 'desc' },
        take,
      }),
    ]);

    const events: TimelineEvent[] = [
      ...visits.map((row): TimelineEvent => ({
        id: row.id,
        type: 'VISIT',
        at: row.visitedAt.toISOString(),
        clinicId: row.clinicId,
        clinicName: row.clinic.name,
        data: presentVisit(row, access),
      })),
      ...vitals.map((row): TimelineEvent => ({
        id: row.id,
        type: 'VITALS',
        at: row.recordedAt.toISOString(),
        clinicId: row.clinicId,
        clinicName: row.clinic.name,
        data: presentVital(row),
      })),
      ...allergies.map((row): TimelineEvent => ({
        id: row.id,
        type: 'ALLERGY',
        at: row.createdAt.toISOString(),
        clinicId: row.clinicId,
        clinicName: row.clinic.name,
        data: presentAllergy(row),
      })),
      ...attachments.map((row): TimelineEvent => ({
        id: row.id,
        type: 'ATTACHMENT',
        at: row.createdAt.toISOString(),
        clinicId: row.clinicId,
        clinicName: row.clinic.name,
        data: presentAttachment(row),
      })),
      ...forms.map((row): TimelineEvent => ({
        id: row.id,
        type: 'CASE_FORM',
        at: row.updatedAt.toISOString(),
        clinicId: row.clinicId,
        clinicName: row.clinic.name,
        data: {
          visitId: row.visitId,
          templateName: row.template.name,
          version: row.version.version,
          submittedByName: row.submittedBy.name,
        },
      })),
      ...prescriptions.map((row): TimelineEvent => ({
        id: row.id,
        type: 'PRESCRIPTION',
        at: (row.issuedAt ?? row.createdAt).toISOString(),
        clinicId: row.clinicId,
        clinicName: row.clinic.name,
        data: {
          visitId: row.visitId,
          doctorName: row.doctor.name,
          medicines: row.items.map((item) => [item.medicineName, item.potency].filter(Boolean).join(' ')),
        },
      })),
    ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

    const page = events.slice(0, limit);
    markAudit(meta, actor, { action: 'TIMELINE_VIEW', entityType: 'PatientRecord', entityId: record.id, clinicId: query.clinicId, read: true });
    return { events: page, nextBefore: events.length > limit ? page[page.length - 1].at : null };
  }
}
