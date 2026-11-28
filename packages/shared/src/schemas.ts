import { z } from 'zod';
import { hhmmToMinutes, isValidIsoDate } from './time';

export const passwordSchema = z.string().min(8).max(128);

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(160),
  password: z.string().min(1).max(128),
});

export const otpPurposeSchema = z.enum(['REGISTER', 'LOGIN', 'RESET_PASSWORD']);

export const otpRequestSchema = z.object({
  mobile: z.string().trim().min(8).max(20),
  purpose: otpPurposeSchema,
});

export const otpVerifySchema = z.object({
  mobile: z.string().trim().min(8).max(20),
  code: z.string().regex(/^\d{6}$/),
  purpose: otpPurposeSchema,
});

const optionalEmail = z.string().trim().email().optional().or(z.literal(''));
const optionalText = z.string().trim().max(500).optional().or(z.literal(''));

export const registerSchema = z
  .object({
    registrationToken: z.string().min(10),
    password: passwordSchema,
    name: z.string().trim().min(2).max(120),
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal('')),
    ageYears: z.number().int().min(0).max(120).optional(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    email: optionalEmail,
    address: optionalText,
    consentAccepted: z.literal(true),
  })
  .superRefine((value, ctx) => {
    const dob = value.dateOfBirth?.trim();
    if (!dob && value.ageYears == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Date of birth or age is required',
        path: ['dateOfBirth'],
      });
    }
    if (dob) {
      const parsed = new Date(`${dob}T00:00:00.000Z`);
      const tooOld = new Date();
      tooOld.setUTCFullYear(tooOld.getUTCFullYear() - 120);
      if (Number.isNaN(parsed.getTime()) || parsed > new Date() || parsed < tooOld) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Date of birth is invalid',
          path: ['dateOfBirth'],
        });
      }
    }
  });

export const resetPasswordSchema = z.object({
  resetToken: z.string().min(10),
  password: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

export const firstLoginPasswordSchema = z.object({
  newPassword: passwordSchema,
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

export const createUserSchema = z
  .object({
    role: z.enum(['SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT']),
    name: z.string().trim().min(2).max(120),
    email: optionalEmail,
    mobile: z.string().trim().max(20).optional().or(z.literal('')),
    clinicId: z.string().trim().min(1).optional().or(z.literal('')),
  })
  .superRefine((value, ctx) => {
    if (!value.email?.trim() && !value.mobile?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Email or mobile is required',
        path: ['email'],
      });
    }
    if (value.role === 'STAFF' && !value.clinicId?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Clinic is required for staff',
        path: ['clinicId'],
      });
    }
  });

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().nullable().optional().or(z.literal('')),
    mobile: z.string().trim().max(20).nullable().optional().or(z.literal('')),
    clinicId: z.string().trim().min(1).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'No changes provided',
  });

export const createClinicSchema = z.object({
  name: z.string().trim().min(2).max(160),
  clinicTypeId: z.string().trim().min(1).max(64),
  address: z.string().trim().min(5).max(500),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(8).max(20),
  managerName: z.string().trim().min(2).max(120),
  managerEmail: z.string().trim().email().max(160),
  managerMobile: z.string().trim().min(8).max(20),
});

export const createClinicTypeSchema = z.object({
  name: z.string().trim().min(2).max(80),
});

export const updateClinicTypeSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'No changes provided',
  });

export const updateClinicSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    ownerId: z.string().trim().min(1).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'No changes provided',
  });

export const createAccountRequestSchema = z
  .object({
    role: z.enum(['DOCTOR', 'STAFF']),
    name: z.string().trim().min(2).max(120),
    email: optionalEmail,
    mobile: z.string().trim().max(20).optional().or(z.literal('')),
  })
  .superRefine((value, ctx) => {
    if (!value.email?.trim() && !value.mobile?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Email or mobile is required',
        path: ['email'],
      });
    }
  });

export const approveAccountSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
});

export const setSharePrescriptionsSchema = z.object({
  sharePrescriptions: z.boolean(),
});

export const prescriptionLookupSchema = z.object({
  mobile: z.string().trim().min(8).max(20),
});

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM in 24-hour time');
const weekday = z.number().int().min(0).max(6);
const isoDate = z.string().refine(isValidIsoDate, 'Use a valid date as YYYY-MM-DD');
const isoInstant = z.string().datetime({ offset: true });

export const clinicTimingSchema = z
  .object({ weekday, open: hhmm, close: hhmm })
  .refine((value) => hhmmToMinutes(value.close) > hhmmToMinutes(value.open), {
    message: 'Closing time must be after opening time',
    path: ['close'],
  });

export const updateClinicProfileSchema = z
  .object({
    address: z.string().trim().max(500).nullable().optional(),
    email: z.string().trim().email().max(160).nullable().optional().or(z.literal('')),
    phone: z.string().trim().min(8).max(20).nullable().optional().or(z.literal('')),
    specialities: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    timings: z.array(clinicTimingSchema).max(21).nullable().optional(),
    logoUrl: z
      .string()
      .trim()
      .max(500)
      .url()
      .refine((value) => value.startsWith('https://'), 'Logo must be an https link')
      .nullable()
      .optional()
      .or(z.literal('')),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'No changes provided',
  });

/** Fee in paise (1/100 rupee) so money is never a float. */
export const setConsultationFeeSchema = z.object({
  feePaise: z.number().int().min(0).max(10_000_000),
});

export const availabilityWindowSchema = z
  .object({
    weekday,
    start: hhmm,
    end: hhmm,
    slotMinutes: z.number().int().min(5).max(240),
  })
  .refine((value) => hhmmToMinutes(value.end) > hhmmToMinutes(value.start), {
    message: 'End time must be after start time',
    path: ['end'],
  });

export const setAvailabilitySchema = z
  .object({ windows: z.array(availabilityWindowSchema).max(42) })
  .superRefine((value, ctx) => {
    const byDay = new Map<number, { start: number; end: number }[]>();
    value.windows.forEach((window, index) => {
      const start = hhmmToMinutes(window.start);
      const end = hhmmToMinutes(window.end);
      const others = byDay.get(window.weekday) ?? [];
      if (others.some((other) => start < other.end && end > other.start)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Time windows on the same day cannot overlap',
          path: ['windows', index, 'start'],
        });
      }
      others.push({ start, end });
      byDay.set(window.weekday, others);
    });
  });

export const slotsQuerySchema = z.object({
  clinicId: z.string().trim().min(1),
  date: isoDate,
});

export const bookAppointmentSchema = z.object({
  clinicId: z.string().trim().min(1),
  startsAt: isoInstant,
  patientId: z.string().trim().min(1).optional(),
  /** Which family member the visit is for. Omit it to book for the account holder. */
  recordId: z.string().trim().min(1).optional(),
});

export const rescheduleAppointmentSchema = z.object({
  startsAt: isoInstant,
});

export const listAppointmentsQuerySchema = z.object({
  clinicId: z.string().trim().min(1).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  status: z.enum(['BOOKED', 'CANCELLED', 'NO_SHOW']).optional(),
});

export const patientLookupQuerySchema = z.object({
  mobile: z.string().trim().min(8).max(20),
});

export const createQueueTokenSchema = z
  .object({
    patientId: z.string().trim().min(1).optional(),
    walkInName: z.string().trim().min(2).max(120).optional(),
    walkInMobile: z.string().trim().max(20).optional().or(z.literal('')),
  })
  .refine((value) => Boolean(value.patientId || value.walkInName), {
    message: 'Choose a patient or enter a name',
    path: ['walkInName'],
  });

export const queueQuerySchema = z.object({
  date: isoDate.optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type FirstLoginPasswordInput = z.infer<typeof firstLoginPasswordSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateClinicInput = z.infer<typeof createClinicSchema>;
export type UpdateClinicInput = z.infer<typeof updateClinicSchema>;
export type CreateClinicTypeInput = z.infer<typeof createClinicTypeSchema>;
export type UpdateClinicTypeInput = z.infer<typeof updateClinicTypeSchema>;
export type CreateAccountRequestInput = z.infer<typeof createAccountRequestSchema>;
export type ApproveAccountInput = z.infer<typeof approveAccountSchema>;
export type SetSharePrescriptionsInput = z.infer<typeof setSharePrescriptionsSchema>;
export type PrescriptionLookupInput = z.infer<typeof prescriptionLookupSchema>;
export type OtpPurpose = z.infer<typeof otpPurposeSchema>;
export type UpdateClinicProfileInput = z.infer<typeof updateClinicProfileSchema>;
export type SetConsultationFeeInput = z.infer<typeof setConsultationFeeSchema>;
export type SetAvailabilityInput = z.infer<typeof setAvailabilitySchema>;
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;
export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;
export type PatientLookupQuery = z.infer<typeof patientLookupQuerySchema>;
export type CreateQueueTokenInput = z.infer<typeof createQueueTokenSchema>;
export type QueueQuery = z.infer<typeof queueQuerySchema>;
