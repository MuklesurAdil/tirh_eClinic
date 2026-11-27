import { z } from 'zod';

/** Shared field rules. Screens reuse these instead of inventing their own. */
export const nameSchema = z.string().trim().min(2, 'Full name is required.').max(120);
export const emailSchema = z.string().trim().email('Enter a valid email address.');
export const mobileSchema = z
  .string()
  .trim()
  .regex(/^(?:\+91[\s-]?)?[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number.');
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters, with a letter and a number.')
  .regex(/[A-Za-z]/, 'Use at least 8 characters, with a letter and a number.')
  .regex(/\d/, 'Use at least 8 characters, with a letter and a number.');
export const dateOfBirthSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date of birth.');
export const feeRupeesSchema = z.coerce.number().positive('Enter the fee in rupees.');
