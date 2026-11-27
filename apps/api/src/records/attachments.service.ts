import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PATIENT_ATTACHMENT_KINDS,
  type CreateAttachmentInput,
  type RecordClinicQuery,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage-provider';
import { RecordAccessService } from './record-access.service';
import { markAudit } from './record-helpers';

const attachmentInclude = {
  clinic: { select: { name: true } },
  uploadedBy: { select: { name: true } },
} satisfies Prisma.AttachmentInclude;
type AttachmentRow = Prisma.AttachmentGetPayload<{ include: typeof attachmentInclude }>;

const MAX_ATTACHMENTS_PER_RECORD = 500;

export function presentAttachment(row: AttachmentRow) {
  return {
    id: row.id,
    clinicId: row.clinicId,
    clinicName: row.clinic.name,
    visitId: row.visitId,
    kind: row.kind,
    fileName: row.fileName,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    status: row.status,
    uploadedById: row.uploadedById,
    uploadedByName: row.uploadedBy.name,
    uploadedByRole: row.uploadedByRole,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Strips path separators and control characters. The name is only ever a label. */
function cleanFileName(input: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = input.replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim();
  return cleaned ? cleaned.slice(0, 200) : 'file';
}

@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RecordAccessService,
    private readonly scope: ClinicScopeService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  /** Step one of an upload: record the file, then hand the client a signed URL to send the bytes to. */
  async create(actor: AuthenticatedUser, recordId: string, dto: CreateAttachmentInput, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);

    if (actor.role === 'PATIENT') {
      if (!(PATIENT_ATTACHMENT_KINDS as readonly string[]).includes(dto.kind)) {
        throw new ForbiddenException({ message: 'You cannot upload this kind of file', code: 'KIND_NOT_ALLOWED' });
      }
      if (dto.visitId) {
        throw new ForbiddenException({ message: 'Only the clinic can attach files to a visit', code: 'VISIT_NOT_ALLOWED' });
      }
      const clinic = await this.prisma.clinic.findFirst({ where: { id: dto.clinicId, isActive: true }, select: { id: true } });
      if (!clinic) throw new NotFoundException({ message: 'Clinic not found', code: 'CLINIC_NOT_FOUND' });
      const booked = await this.prisma.appointment.findFirst({
        where: { recordId: record.id, clinicId: dto.clinicId, status: 'BOOKED' },
        select: { id: true },
      });
      if (!booked) {
        throw new ForbiddenException({ message: 'Book an appointment at this clinic before uploading', code: 'NO_APPOINTMENT' });
      }
    } else {
      this.access.requireEdit(access);
      await this.scope.assertCanAccess(actor, dto.clinicId);
      if (dto.visitId) {
        const visit = await this.prisma.visit.findFirst({
          where: { id: dto.visitId, recordId: record.id, clinicId: dto.clinicId },
          select: { id: true },
        });
        if (!visit) {
          throw new BadRequestException({ message: 'That visit does not belong to this patient and clinic', code: 'VISIT_MISMATCH' });
        }
      }
    }

    const existing = await this.prisma.attachment.count({ where: { recordId: record.id, deletedAt: null } });
    if (existing >= MAX_ATTACHMENTS_PER_RECORD) {
      throw new ConflictException({ message: 'This record has reached its file limit', code: 'ATTACHMENT_LIMIT' });
    }

    const storageKey = `clinics/${dto.clinicId}/records/${record.id}/${randomUUID()}`;
    const created = await this.prisma.attachment.create({
      data: {
        clinicId: dto.clinicId,
        recordId: record.id,
        visitId: dto.visitId ?? null,
        kind: dto.kind,
        fileName: cleanFileName(dto.fileName),
        contentType: dto.contentType,
        sizeBytes: dto.sizeBytes,
        storageKey,
        uploadedById: actor.id,
        uploadedByRole: actor.role,
      },
      include: attachmentInclude,
    });
    const upload = await this.storage.createUploadUrl({
      key: storageKey,
      contentType: dto.contentType,
      sizeBytes: dto.sizeBytes,
    });
    markAudit(meta, actor, { action: 'ATTACHMENT_CREATE', entityType: 'Attachment', entityId: created.id, clinicId: dto.clinicId });
    return { attachment: presentAttachment(created), upload };
  }

  /** Step two: confirm the bytes arrived at the size that was declared. */
  async complete(actor: AuthenticatedUser, attachmentId: string, meta: RequestMeta) {
    const row = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, deletedAt: null },
      include: attachmentInclude,
    });
    if (!row || row.uploadedById !== actor.id) {
      throw new NotFoundException({ message: 'File not found', code: 'ATTACHMENT_NOT_FOUND' });
    }
    if (row.status === 'READY') return presentAttachment(row);

    const stored = await this.storage.stat(row.storageKey);
    if (!stored) {
      throw new BadRequestException({ message: 'The file has not been uploaded yet', code: 'UPLOAD_MISSING' });
    }
    if (stored.sizeBytes !== row.sizeBytes) {
      await this.discard(row.id, row.storageKey);
      throw new BadRequestException({ message: 'The uploaded file is not the size that was declared', code: 'UPLOAD_SIZE_MISMATCH' });
    }
    const ready = await this.prisma.attachment.update({
      where: { id: row.id },
      data: { status: 'READY', readyAt: new Date() },
      include: attachmentInclude,
    });
    markAudit(meta, actor, { action: 'ATTACHMENT_UPLOAD', entityType: 'Attachment', entityId: row.id, clinicId: row.clinicId });
    return presentAttachment(ready);
  }

  async list(actor: AuthenticatedUser, recordId: string, query: RecordClinicQuery, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    const rows = await this.prisma.attachment.findMany({
      where: {
        recordId: record.id,
        status: 'READY',
        deletedAt: null,
        clinicId: this.access.clinicWhere(access, query.clinicId),
      },
      include: attachmentInclude,
      orderBy: { createdAt: 'desc' },
      take: MAX_ATTACHMENTS_PER_RECORD,
    });
    markAudit(meta, actor, { action: 'ATTACHMENT_LIST_VIEW', entityType: 'PatientRecord', entityId: record.id, clinicId: query.clinicId, read: true });
    return rows.map(presentAttachment);
  }

  async download(actor: AuthenticatedUser, attachmentId: string, meta: RequestMeta) {
    const { row } = await this.loadVisible(actor, attachmentId);
    const signed = await this.storage.createDownloadUrl({
      key: row.storageKey,
      fileName: row.fileName,
      contentType: row.contentType,
    });
    markAudit(meta, actor, { action: 'ATTACHMENT_DOWNLOAD', entityType: 'Attachment', entityId: row.id, clinicId: row.clinicId, read: true });
    return { url: signed.url, expiresInSeconds: signed.expiresInSeconds, fileName: row.fileName };
  }

  /** Only the person who uploaded a file, or the doctor who owns the clinic, can remove it. */
  async remove(actor: AuthenticatedUser, attachmentId: string, meta: RequestMeta) {
    const { row } = await this.loadVisible(actor, attachmentId);
    const isUploader = row.uploadedById === actor.id;
    const isOwningDoctor = actor.role === 'DOCTOR';
    if (!isUploader && !isOwningDoctor) {
      throw new ForbiddenException({ message: 'You cannot remove this file', code: 'ATTACHMENT_DELETE_FORBIDDEN' });
    }
    await this.discard(row.id, row.storageKey);
    markAudit(meta, actor, { action: 'ATTACHMENT_DELETE', entityType: 'Attachment', entityId: row.id, clinicId: row.clinicId });
    return { id: row.id, deleted: true };
  }

  private async loadVisible(actor: AuthenticatedUser, attachmentId: string) {
    const row = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, status: 'READY', deletedAt: null },
      include: attachmentInclude,
    });
    if (!row) throw new NotFoundException({ message: 'File not found', code: 'ATTACHMENT_NOT_FOUND' });
    const { access } = await this.access.resolve(actor, row.recordId);
    if (!this.access.inScope(access, row.clinicId)) {
      throw new NotFoundException({ message: 'File not found', code: 'ATTACHMENT_NOT_FOUND' });
    }
    return { row, access };
  }

  private async discard(id: string, storageKey: string) {
    await this.prisma.attachment.update({ where: { id }, data: { deletedAt: new Date() } });
    try {
      await this.storage.remove(storageKey);
    } catch {
      this.logger.error('Could not remove a stored file');
    }
  }
}
