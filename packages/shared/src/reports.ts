import { z } from 'zod';
import { isValidIsoDate } from './time';

export const CLINIC_MODULES = ['appointments', 'queue', 'records', 'consult', 'billing'] as const;
export type ClinicModule = (typeof CLINIC_MODULES)[number];

export const DEFAULT_CLINIC_MODULES: Record<ClinicModule, boolean> = {
  appointments: true,
  queue: true,
  records: true,
  consult: true,
  billing: true,
};

const isoDate = z.string().refine(isValidIsoDate, 'Use a real calendar date');

export const clinicModulesSchema = z.object({
  appointments: z.boolean(),
  queue: z.boolean(),
  records: z.boolean(),
  consult: z.boolean(),
  billing: z.boolean(),
});

export const clinicPlanSchema = z.object({
  modules: clinicModulesSchema,
  /** Null removes the cap. */
  smsQuota: z.number().int().min(0).max(1_000_000).nullable(),
});

export const clinicReportQuerySchema = z
  .object({
    clinicId: z.string().trim().min(1),
    from: isoDate,
    to: isoDate,
  })
  .refine((value) => value.to >= value.from, { message: 'The end date is before the start date', path: ['to'] });

export type ClinicPlanInput = z.infer<typeof clinicPlanSchema>;
export type ClinicReportQuery = z.infer<typeof clinicReportQuerySchema>;
