import { z } from 'zod';
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES } from './records';

export const CONSULTATION_STATUSES = ['WAITING', 'IN_PROGRESS', 'ENDED', 'CANCELLED'] as const;
export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

export const joinConsultationSchema = z.object({
  appointmentId: z.string().trim().min(1),
});

export const consultationClinicQuerySchema = z.object({
  clinicId: z.string().trim().min(1),
});

/** WebRTC signalling payloads for the local (no-vendor) video driver. */
export const signalTypes = ['offer', 'answer', 'ice'] as const;
export const postSignalSchema = z.object({
  type: z.enum(signalTypes),
  payload: z.record(z.unknown()),
});

export const signalQuerySchema = z.object({
  type: z.enum(signalTypes),
  after: z.coerce.number().int().min(0).optional(),
});

export const postConsultationMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const consultationFileSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(ALLOWED_UPLOAD_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
});

export type JoinConsultationInput = z.infer<typeof joinConsultationSchema>;
export type PostConsultationMessageInput = z.infer<typeof postConsultationMessageSchema>;
export type ConsultationFileInput = z.infer<typeof consultationFileSchema>;
export type ConsultationClinicQuery = z.infer<typeof consultationClinicQuerySchema>;
export type PostSignalInput = z.infer<typeof postSignalSchema>;
export type SignalQuery = z.infer<typeof signalQuerySchema>;
