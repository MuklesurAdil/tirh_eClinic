import { z } from 'zod';
import { messages } from '@/lib/messages';

/** Shared field rules. Screens reuse these instead of inventing their own. */
export const nameSchema = z.string().trim().min(2, messages.fields.name).max(120, messages.fields.name);
export const emailSchema = z.string().trim().email(messages.fields.email);
export const mobileSchema = z
  .string()
  .trim()
  .regex(/^(?:\+91[\s-]?)?[6-9]\d{9}$/, messages.fields.mobile);
export const passwordSchema = z
  .string()
  .min(8, messages.fields.password)
  .regex(/[A-Za-z]/, messages.fields.password)
  .regex(/\d/, messages.fields.password);
export const dateOfBirthSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, messages.fields.dateOfBirth);
export const feeRupeesSchema = z.coerce.number().positive(messages.fields.amount);
export const otpSchema = z.string().regex(/^\d{6}$/, messages.fields.otp);

export function firstZodError(error: z.ZodError): string {
  return error.issues[0]?.message ?? messages.server;
}
