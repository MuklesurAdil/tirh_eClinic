import { z } from 'zod';
import { MAX_MEDICINE_NAME } from './prescriptions';

/** Spreadsheet import for type or clinic medicine catalogues. */
export const MAX_MEDICINE_IMPORT_ROWS = 2000;
export const MAX_MEDICINE_IMPORT_BYTES = 2 * 1024 * 1024;

export const MEDICINE_IMPORT_COLUMNS = ['name', 'potency', 'dosage', 'notes'] as const;

export const upsertMedicineSchema = z.object({
  name: z.string().trim().min(1).max(MAX_MEDICINE_NAME),
  potency: z.string().trim().max(40).optional().or(z.literal('')),
  dosage: z.string().trim().max(120).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean().optional(),
});

export const updateMedicineSchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_MEDICINE_NAME).optional(),
    potency: z.string().trim().max(40).optional().or(z.literal('')),
    dosage: z.string().trim().max(120).nullable().optional().or(z.literal('')),
    notes: z.string().trim().max(500).nullable().optional().or(z.literal('')),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'No changes provided',
  });

export const listMedicinesQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
});

export const pushMedicinesSchema = z.object({
  /** When set, push only to this clinic. When omitted, push to every clinic of the type. */
  clinicId: z.string().trim().min(1).optional(),
});

export type UpsertMedicineInput = z.infer<typeof upsertMedicineSchema>;
export type UpdateMedicineInput = z.infer<typeof updateMedicineSchema>;
export type ListMedicinesQuery = z.infer<typeof listMedicinesQuerySchema>;
export type PushMedicinesInput = z.infer<typeof pushMedicinesSchema>;
