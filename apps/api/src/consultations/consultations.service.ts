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
import { AppointmentsService } from '../appointments/appointments.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { markAudit, openText, sealText } from '../records/record-helpers';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage-provider';
import { LocalVideoProvider } from '../video/local-video.provider';
import { VIDEO_PROVIDER, type VideoJoin, type VideoProvider } from '../video/video-provider';

const consultationInclude = {
  clinic: { select: { id: true, name: true } },
  doctor: { select: { id: true, name: true } },
  patient: { select: { id: true, name: true, mobile: true } },
  record: { select: { id: true, kind: true, name: true } },
  appointment: { select: { id: true, startsAt: true, endsAt: true, status: true } },
} satisfies Prisma.ConsultationInclude;

type ConsultationRow = Prisma.ConsultationGetPayload<{ include: typeof consultationInclude }>;

const MAX_CHAT_MESSAGES = 200;
const MAX_CHAT_FILES = 30;

const messageInclude = {
  sender: { select: { id: true, name: true } },
  attachment: { select: { id: true, fileName: true, contentType: true, sizeBytes: true, status: true, deletedAt: true } },
} satisfies Prisma.ConsultationMessageInclude;

type MessageRow = Prisma.ConsultationMessageGetPayload<{ include: typeof messageInclude }>;

function presentMessage(row: MessageRow) {
  const file = row.attachment && row.attachment.status === 'READY' && !row.attachment.deletedAt ? row.attachment : null;
  return {
    id: row.id,
    senderId: row.sender.id,
    senderName: row.sender.name,
    body: openText(row.bodyEncrypted),
    createdAt: row.createdAt.toISOString(),
    attachment: file
      ? { id: file.id, fileName: file.fileName, contentType: file.contentType, sizeBytes: file.sizeBytes }
      : null,
  };
}

function cleanFileName(input: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = input.replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim();
  return cleaned ? cleaned.slice(0, 200) : 'file';
}

function present(row: ConsultationRow, video?: VideoJoin | null) {
  return {
    id: row.id,
    clinicId: row.clinicId,
    clinicName: row.clinic.name,
    appointmentId: row.appointmentId,
    visitId: row.visitId,
    doctorId: row.doctorId,
    doctorName: row.doctor.name,
    patientId: row.patientId,
    patientName: row.patient.name,
    recordId: row.recordId,
    recordName: row.record.kind === 'SELF' ? row.patient.name : row.record.name,
    status: row.status,
    waitingJoinedAt: row.waitingJoinedAt?.toISOString() ?? null,
    admittedAt: row.admittedAt?.toISOString() ?? null,
    startedAt: row.startedAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    appointmentStartsAt: row.appointment.startsAt.toISOString(),
    video: video ?? null,
  };
}

@Injectable()
export class ConsultationsService {
  private readonly logger = new Logger(ConsultationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
    private readonly appointments: AppointmentsService,
    @Inject(VIDEO_PROVIDER) private readonly video: VideoProvider,
    private readonly localVideo: LocalVideoProvider,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  /** Patient enters the waiting room for a booked appointment. */
  async joinWaiting(actor: AuthenticatedUser, appointmentId: string, meta: RequestMeta) {
    if (actor.role !== 'PATIENT') {
      throw new ForbiddenException({ message: 'Only the patient joins the waiting room this way', code: 'ROLE_FORBIDDEN' });
    }
    await this.appointments.expireMissed({ id: appointmentId, patientId: actor.id });
    const appointment = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, patientId: actor.id, status: 'BOOKED' },
      include: { clinic: { select: { id: true, name: true, isActive: true } }, record: { select: { id: true } } },
    });
    if (!appointment || !appointment.clinic.isActive) {
      throw new NotFoundException({ message: 'Appointment not found', code: 'APPOINTMENT_NOT_FOUND' });
    }
    if (!appointment.recordId) {
      throw new BadRequestException({ message: 'This appointment has no patient record', code: 'RECORD_REQUIRED' });
    }

    const existing = await this.prisma.consultation.findUnique({
      where: { appointmentId: appointment.id },
      include: consultationInclude,
    });
    if (existing) {
      if (existing.status === 'CANCELLED' || existing.status === 'ENDED') {
        throw new ConflictException({ message: 'This consultation has already ended', code: 'CONSULT_CLOSED' });
      }
      if (!existing.waitingJoinedAt) {
        await this.prisma.consultation.update({ where: { id: existing.id }, data: { waitingJoinedAt: new Date() } });
      }
      markAudit(meta, actor, { action: 'CONSULT_WAIT', entityType: 'Consultation', entityId: existing.id, clinicId: existing.clinicId });
      return present(await this.reload(existing.id));
    }

    const created = await this.prisma.consultation.create({
      data: {
        clinicId: appointment.clinicId,
        appointmentId: appointment.id,
        doctorId: appointment.doctorId,
        patientId: appointment.patientId,
        recordId: appointment.recordId,
        status: 'WAITING',
        waitingJoinedAt: new Date(),
      },
      include: consultationInclude,
    });
    markAudit(meta, actor, { action: 'CONSULT_WAIT', entityType: 'Consultation', entityId: created.id, clinicId: created.clinicId });
    return present(created);
  }

  /** Doctor's waiting-room list for one clinic. */
  async waiting(actor: AuthenticatedUser, clinicId: string, meta: RequestMeta) {
    if (actor.role !== 'DOCTOR') {
      throw new ForbiddenException({ message: 'Only the doctor can open the waiting room', code: 'ROLE_FORBIDDEN' });
    }
    await this.scope.assertCanAccess(actor, clinicId);
    const rows = await this.prisma.consultation.findMany({
      where: { clinicId, doctorId: actor.id, status: 'WAITING' },
      include: consultationInclude,
      orderBy: { waitingJoinedAt: 'asc' },
    });
    markAudit(meta, actor, { action: 'CONSULT_WAITING_LIST', entityType: 'Clinic', entityId: clinicId, clinicId, read: true });
    return rows.map((row) => present(row));
  }

  async get(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.loadVisible(actor, id);
    const video = await this.maybeJoin(actor, row);
    markAudit(meta, actor, { action: 'CONSULT_VIEW', entityType: 'Consultation', entityId: row.id, clinicId: row.clinicId, read: true });
    return present(row, video);
  }

  /** Doctor admits the waiting patient, opens the video room, and starts a visit if needed. */
  async admit(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    if (actor.role !== 'DOCTOR') {
      throw new ForbiddenException({ message: 'Only the doctor can admit a patient', code: 'ROLE_FORBIDDEN' });
    }
    const row = await this.loadVisible(actor, id);
    if (row.doctorId !== actor.id) {
      throw new ForbiddenException({ message: 'This consultation belongs to another doctor', code: 'ROLE_FORBIDDEN' });
    }
    if (row.status === 'ENDED' || row.status === 'CANCELLED') {
      throw new ConflictException({ message: 'This consultation has already ended', code: 'CONSULT_CLOSED' });
    }

    let visitId = row.visitId;
    if (!visitId) {
      const existingVisit = await this.prisma.visit.findFirst({
        where: { appointmentId: row.appointmentId },
        select: { id: true },
      });
      if (existingVisit) {
        visitId = existingVisit.id;
      } else {
        const visit = await this.prisma.visit.create({
          data: {
            clinicId: row.clinicId,
            recordId: row.recordId,
            doctorId: row.doctorId,
            appointmentId: row.appointmentId,
            chiefComplaintEncrypted: null,
            notesEncrypted: null,
          },
          select: { id: true },
        });
        visitId = visit.id;
      }
    }

    const room = row.videoRoomId
      ? { roomId: row.videoRoomId }
      : await this.video.createRoom({ consultationId: row.id });

    const updated = await this.prisma.consultation.update({
      where: { id: row.id },
      data: {
        status: 'IN_PROGRESS',
        admittedAt: row.admittedAt ?? new Date(),
        startedAt: row.startedAt ?? new Date(),
        visitId,
        videoRoomId: room.roomId,
      },
      include: consultationInclude,
    });
    const video = await this.video.createJoinToken({
      roomId: room.roomId,
      consultationId: updated.id,
      userId: actor.id,
      role: 'doctor',
      displayName: actor.name,
    });
    markAudit(meta, actor, { action: 'CONSULT_ADMIT', entityType: 'Consultation', entityId: updated.id, clinicId: updated.clinicId });
    return present(updated, video);
  }

  async end(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.loadVisible(actor, id);
    if (actor.role !== 'DOCTOR' && actor.role !== 'PATIENT') {
      throw new ForbiddenException({ message: 'You cannot end this consultation', code: 'ROLE_FORBIDDEN' });
    }
    if (row.status === 'ENDED' || row.status === 'CANCELLED') return present(row);
    if (row.videoRoomId) {
      try {
        await this.video.closeRoom(row.videoRoomId);
      } catch {
        // Ending the consult still succeeds if the provider fails to close the room.
      }
    }
    const updated = await this.prisma.consultation.update({
      where: { id: row.id },
      data: { status: 'ENDED', endedAt: new Date(), endedById: actor.id },
      include: consultationInclude,
    });
    markAudit(meta, actor, { action: 'CONSULT_END', entityType: 'Consultation', entityId: updated.id, clinicId: updated.clinicId });
    return present(updated);
  }

  /** Local WebRTC signalling. The mock driver ignores these. */
  async postSignal(
    actor: AuthenticatedUser,
    id: string,
    input: { type: string; payload: Record<string, unknown> },
  ) {
    const row = await this.loadVisible(actor, id);
    if (row.status !== 'IN_PROGRESS' || !row.videoRoomId) {
      throw new ConflictException({ message: 'The video room is not open', code: 'ROOM_NOT_OPEN' });
    }
    const entry = this.localVideo.pushSignal(row.videoRoomId, actor.id, input.type, input.payload);
    return { id: entry.id };
  }

  async listSignals(actor: AuthenticatedUser, id: string, type: string, after = 0) {
    const row = await this.loadVisible(actor, id);
    if (!row.videoRoomId) return { signals: [] as { id: number; fromUserId: string; type: string; payload: Record<string, unknown> }[] };
    const signals = this.localVideo
      .listSignals(row.videoRoomId, after, actor.id)
      .filter((item) => item.type === type)
      .map((item) => ({ id: item.id, fromUserId: item.fromUserId, type: item.type, payload: item.payload }));
    return { signals };
  }

  /** Chat history for the people in the consult, and for an admin watching it. */
  async listMessages(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.loadVisible(actor, id);
    const messages = await this.prisma.consultationMessage.findMany({
      where: { consultationId: row.id },
      include: messageInclude,
      orderBy: { createdAt: 'asc' },
      take: MAX_CHAT_MESSAGES,
    });
    markAudit(meta, actor, { action: 'CONSULT_CHAT_VIEW', entityType: 'Consultation', entityId: row.id, clinicId: row.clinicId, read: true });
    return messages.map(presentMessage);
  }

  async postMessage(actor: AuthenticatedUser, id: string, body: string, meta: RequestMeta) {
    const row = await this.requireLive(actor, id);
    await this.assertRoom(row.id);
    const created = await this.prisma.consultationMessage.create({
      data: {
        consultationId: row.id,
        clinicId: row.clinicId,
        senderId: actor.id,
        bodyEncrypted: sealText(body),
      },
      include: messageInclude,
    });
    markAudit(meta, actor, { action: 'CONSULT_MESSAGE', entityType: 'ConsultationMessage', entityId: created.id, clinicId: row.clinicId });
    return presentMessage(created);
  }

  /** Step one of sharing a file inside the consult. The file is also stored on the patient record. */
  async declareFile(
    actor: AuthenticatedUser,
    id: string,
    input: { fileName: string; contentType: string; sizeBytes: number },
    meta: RequestMeta,
  ) {
    const row = await this.requireLive(actor, id);
    const existing = await this.prisma.attachment.count({
      where: { consultationId: row.id, deletedAt: null },
    });
    if (existing >= MAX_CHAT_FILES) {
      throw new ConflictException({ message: 'This consultation has reached its file limit', code: 'CHAT_FILE_LIMIT' });
    }
    const storageKey = `clinics/${row.clinicId}/records/${row.recordId}/${randomUUID()}`;
    const created = await this.prisma.attachment.create({
      data: {
        clinicId: row.clinicId,
        recordId: row.recordId,
        visitId: row.visitId,
        consultationId: row.id,
        kind: 'OTHER',
        fileName: cleanFileName(input.fileName),
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        storageKey,
        uploadedById: actor.id,
        uploadedByRole: actor.role,
      },
    });
    const upload = await this.storage.createUploadUrl({
      key: storageKey,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    });
    markAudit(meta, actor, { action: 'CONSULT_FILE_CREATE', entityType: 'Attachment', entityId: created.id, clinicId: row.clinicId });
    return {
      attachment: { id: created.id, fileName: created.fileName, contentType: created.contentType, sizeBytes: created.sizeBytes },
      upload,
    };
  }

  /** Step two: confirm the bytes, then add a chat line for the file. */
  async completeFile(actor: AuthenticatedUser, id: string, attachmentId: string, meta: RequestMeta) {
    const row = await this.requireLive(actor, id);
    const file = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, consultationId: row.id, deletedAt: null, uploadedById: actor.id },
    });
    if (!file) throw new NotFoundException({ message: 'File not found', code: 'ATTACHMENT_NOT_FOUND' });

    const existing = await this.prisma.consultationMessage.findUnique({
      where: { attachmentId: file.id },
      include: messageInclude,
    });
    if (existing) return presentMessage(existing);

    if (file.status !== 'READY') {
      const stored = await this.storage.stat(file.storageKey);
      if (!stored) throw new BadRequestException({ message: 'The file has not been uploaded yet', code: 'UPLOAD_MISSING' });
      if (stored.sizeBytes !== file.sizeBytes) {
        await this.discardFile(file.id, file.storageKey);
        throw new BadRequestException({ message: 'The uploaded file is not the size that was declared', code: 'UPLOAD_SIZE_MISMATCH' });
      }
    }

    await this.assertRoom(row.id);
    const message = await this.prisma.$transaction(async (tx) => {
      if (file.status !== 'READY') {
        await tx.attachment.update({ where: { id: file.id }, data: { status: 'READY', readyAt: new Date() } });
      }
      return tx.consultationMessage.create({
        data: {
          consultationId: row.id,
          clinicId: row.clinicId,
          senderId: actor.id,
          attachmentId: file.id,
        },
        include: messageInclude,
      });
    });
    markAudit(meta, actor, { action: 'CONSULT_FILE_UPLOAD', entityType: 'Attachment', entityId: file.id, clinicId: row.clinicId });
    return presentMessage(message);
  }

  private async requireLive(actor: AuthenticatedUser, id: string): Promise<ConsultationRow> {
    const row = await this.loadVisible(actor, id);
    if (actor.role !== 'DOCTOR' && actor.role !== 'PATIENT') {
      throw new ForbiddenException({ message: 'Only the doctor and patient can write in the consult', code: 'ROLE_FORBIDDEN' });
    }
    if (row.status !== 'IN_PROGRESS') {
      throw new ConflictException({ message: 'Chat is only open during the consultation', code: 'CONSULT_NOT_LIVE' });
    }
    return row;
  }

  private async assertRoom(consultationId: string) {
    const count = await this.prisma.consultationMessage.count({ where: { consultationId } });
    if (count >= MAX_CHAT_MESSAGES) {
      throw new ConflictException({ message: 'This consultation has reached its message limit', code: 'CHAT_LIMIT' });
    }
  }

  private async discardFile(id: string, storageKey: string) {
    await this.prisma.attachment.update({ where: { id }, data: { deletedAt: new Date() } });
    try {
      await this.storage.remove(storageKey);
    } catch {
      this.logger.error('Could not remove a stored file');
    }
  }

  private async maybeJoin(actor: AuthenticatedUser, row: ConsultationRow): Promise<VideoJoin | null> {
    if (row.status !== 'IN_PROGRESS' || !row.videoRoomId) return null;
    if (actor.role !== 'DOCTOR' && actor.role !== 'PATIENT') return null;
    return this.video.createJoinToken({
      roomId: row.videoRoomId,
      consultationId: row.id,
      userId: actor.id,
      role: actor.role === 'DOCTOR' ? 'doctor' : 'patient',
      displayName: actor.name,
    });
  }

  private async loadVisible(actor: AuthenticatedUser, id: string): Promise<ConsultationRow> {
    const row = await this.prisma.consultation.findUnique({ where: { id }, include: consultationInclude });
    if (!row) throw new NotFoundException({ message: 'Consultation not found', code: 'CONSULT_NOT_FOUND' });
    if (actor.role === 'PATIENT' && row.patientId !== actor.id) {
      throw new NotFoundException({ message: 'Consultation not found', code: 'CONSULT_NOT_FOUND' });
    }
    if (actor.role === 'DOCTOR') {
      await this.scope.assertCanAccess(actor, row.clinicId);
      if (row.doctorId !== actor.id) {
        throw new NotFoundException({ message: 'Consultation not found', code: 'CONSULT_NOT_FOUND' });
      }
    }
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      // Admins may observe read-only; they do not get a video join token.
      return row;
    }
    if (actor.role === 'STAFF') {
      throw new ForbiddenException({ message: 'Staff do not join video consultations', code: 'ROLE_FORBIDDEN' });
    }
    return row;
  }

  private reload(id: string) {
    return this.prisma.consultation.findUniqueOrThrow({ where: { id }, include: consultationInclude });
  }
}
