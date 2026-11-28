import { z } from 'zod';

export const MAX_PRESCRIPTION_ITEMS = 40;
export const MAX_MEDICINE_NAME = 120;

export const prescriptionItemSchema = z.object({
  medicineName: z.string().trim().min(1).max(MAX_MEDICINE_NAME),
  potency: z.string().trim().max(40).optional(),
  dosage: z.string().trim().min(1).max(120),
  frequency: z.string().trim().max(80).optional(),
  duration: z.string().trim().max(80).optional(),
  instructions: z.string().trim().max(300).optional(),
});

export const createPrescriptionSchema = z.object({
  visitId: z.string().trim().min(1),
  notes: z.string().trim().max(2000).optional(),
  items: z.array(prescriptionItemSchema).min(1).max(MAX_PRESCRIPTION_ITEMS),
  /** When true, the prescription is issued immediately and a PDF is prepared. */
  issue: z.boolean().optional(),
});

export const updatePrescriptionSchema = z
  .object({
    notes: z.string().trim().max(2000).nullable().optional(),
    items: z.array(prescriptionItemSchema).min(1).max(MAX_PRESCRIPTION_ITEMS).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), { message: 'No changes provided' });

export const medicineSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(80),
  clinicId: z.string().trim().min(1).optional(),
});

export const favouriteMedicineSchema = z.object({
  medicineName: z.string().trim().min(1).max(MAX_MEDICINE_NAME),
  potency: z.string().trim().max(40).optional(),
  dosage: z.string().trim().max(120).optional(),
  frequency: z.string().trim().max(80).optional(),
  duration: z.string().trim().max(80).optional(),
  instructions: z.string().trim().max(300).optional(),
});

export const doctorProfileSchema = z
  .object({
    registrationNumber: z.string().trim().min(3).max(60).nullable().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), { message: 'No changes provided' });

export const prescriptionFormatSchema = z.enum(['CLASSIC', 'COMPACT', 'LETTERHEAD']);

export const createPrescriptionTemplateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  format: prescriptionFormatSchema,
  headerText: z.string().trim().max(500).optional().or(z.literal('')),
  footerText: z.string().trim().max(500).optional().or(z.literal('')),
  isDefault: z.boolean().optional(),
});

export const updatePrescriptionTemplateSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    format: prescriptionFormatSchema.optional(),
    headerText: z.string().trim().max(500).nullable().optional().or(z.literal('')),
    footerText: z.string().trim().max(500).nullable().optional().or(z.literal('')),
    isDefault: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), { message: 'No changes provided' });

export type PrescriptionItemInput = z.infer<typeof prescriptionItemSchema>;
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
export type UpdatePrescriptionInput = z.infer<typeof updatePrescriptionSchema>;
export type MedicineSearchQuery = z.infer<typeof medicineSearchQuerySchema>;
export type FavouriteMedicineInput = z.infer<typeof favouriteMedicineSchema>;
export type DoctorProfileInput = z.infer<typeof doctorProfileSchema>;
export type PrescriptionFormat = z.infer<typeof prescriptionFormatSchema>;
export type CreatePrescriptionTemplateInput = z.infer<typeof createPrescriptionTemplateSchema>;
export type UpdatePrescriptionTemplateInput = z.infer<typeof updatePrescriptionTemplateSchema>;
