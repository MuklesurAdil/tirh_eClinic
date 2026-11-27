import { z } from 'zod';
import { caseFormDefinitionSchema } from './case-forms';
import { STAFF_DELEGABLE_PERMISSIONS } from './permissions';
import { isValidIsoDate, todayInIst } from './time';

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const RELATIONSHIPS = ['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER'] as const;
export const ALLERGY_SEVERITIES = ['MILD', 'MODERATE', 'SEVERE'] as const;
export const ATTACHMENT_KINDS = ['REPORT', 'PRESCRIPTION', 'XRAY', 'IMAGE', 'REFERRAL', 'CONSENT', 'OTHER'] as const;
/** Kinds a patient may upload before a consult. Consent forms and referrals come from the clinic. */
export const PATIENT_ATTACHMENT_KINDS = ['REPORT', 'PRESCRIPTION', 'XRAY', 'IMAGE', 'OTHER'] as const;
export const ALLOWED_UPLOAD_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_DEPENDENTS = 10;

const id = z.string().trim().min(1);

const birthDate = z
  .string()
  .trim()
  .refine(isValidIsoDate, 'Enter a valid date')
  .refine((value) => value <= todayInIst(), 'Date of birth cannot be in the future')
  .refine((value) => value >= '1900-01-01', 'Enter a valid date');

export const createDependentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  dateOfBirth: birthDate,
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  relationship: z.enum(RELATIONSHIPS),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
});

export const updateRecordProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    dateOfBirth: birthDate.optional(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
    bloodGroup: z.enum(BLOOD_GROUPS).nullable().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), { message: 'No changes provided' });

export const createVitalsSchema = z
  .object({
    clinicId: id,
    visitId: id.optional(),
    heightCm: z.number().min(30).max(272).optional(),
    weightKg: z.number().min(1).max(500).optional(),
    temperatureC: z.number().min(30).max(45).optional(),
    pulseBpm: z.number().int().min(20).max(250).optional(),
    systolic: z.number().int().min(40).max(300).optional(),
    diastolic: z.number().int().min(20).max(200).optional(),
    spo2: z.number().int().min(50).max(100).optional(),
    respiratoryRate: z.number().int().min(4).max(80).optional(),
  })
  .superRefine((value, ctx) => {
    const readings = [
      value.heightCm,
      value.weightKg,
      value.temperatureC,
      value.pulseBpm,
      value.systolic,
      value.diastolic,
      value.spo2,
      value.respiratoryRate,
    ];
    if (readings.every((item) => item === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['weightKg'], message: 'Enter at least one reading' });
    }
    if ((value.systolic === undefined) !== (value.diastolic === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['diastolic'], message: 'Enter both blood pressure values' });
    } else if (value.systolic !== undefined && value.diastolic !== undefined && value.systolic <= value.diastolic) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['systolic'], message: 'Systolic must be higher than diastolic' });
    }
  });

export const createAllergySchema = z.object({
  clinicId: id,
  substance: z.string().trim().min(2).max(120),
  reaction: z.string().trim().max(300).optional(),
  severity: z.enum(ALLERGY_SEVERITIES),
});

export const createVisitSchema = z.object({
  clinicId: id,
  appointmentId: id.optional(),
  chiefComplaint: z.string().trim().min(1).max(500),
  notes: z.string().trim().max(20000).optional(),
});

export const updateVisitSchema = z
  .object({
    chiefComplaint: z.string().trim().min(1).max(500).optional(),
    notes: z.string().trim().max(20000).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), { message: 'No changes provided' });

export const createAttachmentSchema = z.object({
  clinicId: id,
  visitId: id.optional(),
  kind: z.enum(ATTACHMENT_KINDS),
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(ALLOWED_UPLOAD_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
});

export const timelineQuerySchema = z.object({
  clinicId: id.optional(),
  before: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const recordClinicQuerySchema = z.object({
  clinicId: id.optional(),
});

export const staffPermissionsSchema = z.object({
  permissions: z.array(z.enum(STAFF_DELEGABLE_PERMISSIONS)).max(STAFF_DELEGABLE_PERMISSIONS.length),
});

export const clinicStaffQuerySchema = z.object({
  clinicId: id,
});

export const createCaseFormTemplateSchema = z.object({
  clinicId: id,
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional(),
  schema: caseFormDefinitionSchema,
});

export const updateCaseFormTemplateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(300).nullable().optional(),
    isActive: z.boolean().optional(),
    schema: caseFormDefinitionSchema.optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), { message: 'No changes provided' });

export const caseFormTemplatesQuerySchema = z.object({
  clinicId: id,
});

export const caseFormVersionQuerySchema = z.object({
  version: z.coerce.number().int().min(1).optional(),
});

export const submitCaseFormSchema = z.object({
  answers: z.record(z.unknown()),
});

export type CreateDependentInput = z.infer<typeof createDependentSchema>;
export type UpdateRecordProfileInput = z.infer<typeof updateRecordProfileSchema>;
export type CreateVitalsInput = z.infer<typeof createVitalsSchema>;
export type CreateAllergyInput = z.infer<typeof createAllergySchema>;
export type CreateVisitInput = z.infer<typeof createVisitSchema>;
export type UpdateVisitInput = z.infer<typeof updateVisitSchema>;
export type CreateAttachmentInput = z.infer<typeof createAttachmentSchema>;
export type TimelineQuery = z.infer<typeof timelineQuerySchema>;
export type RecordClinicQuery = z.infer<typeof recordClinicQuerySchema>;
export type StaffPermissionsInput = z.infer<typeof staffPermissionsSchema>;
export type ClinicStaffQuery = z.infer<typeof clinicStaffQuerySchema>;
export type CreateCaseFormTemplateInput = z.infer<typeof createCaseFormTemplateSchema>;
export type UpdateCaseFormTemplateInput = z.infer<typeof updateCaseFormTemplateSchema>;
export type CaseFormTemplatesQuery = z.infer<typeof caseFormTemplatesQuerySchema>;
export type CaseFormVersionQuery = z.infer<typeof caseFormVersionQuerySchema>;
export type SubmitCaseFormInput = z.infer<typeof submitCaseFormSchema>;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];
