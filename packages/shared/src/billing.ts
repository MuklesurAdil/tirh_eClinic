import { z } from 'zod';
import { isValidIsoDate } from './time';

export const PAYMENT_MODES = ['CASH', 'CARD', 'UPI', 'ONLINE'] as const;
export type PaymentModeName = (typeof PAYMENT_MODES)[number];

/** Modes a clinic can record at the desk. Online payments go through PaymentProvider. */
export const DESK_PAYMENT_MODES = ['CASH', 'CARD', 'UPI'] as const;

export const INVOICE_STATUSES = ['OPEN', 'PARTIAL', 'PAID'] as const;
export type InvoiceStatusName = (typeof INVOICE_STATUSES)[number];

const id = z.string().trim().min(1);
const isoDate = z.string().refine(isValidIsoDate, 'Use a real calendar date');

export const createInvoiceSchema = z.object({
  appointmentId: id,
});

export const recordPaymentSchema = z.object({
  mode: z.enum(DESK_PAYMENT_MODES),
  amountPaise: z.number().int().positive().max(10_000_000),
  reference: z.string().trim().max(80).optional(),
});

export const onlinePaymentSchema = z.object({
  amountPaise: z.number().int().positive().max(10_000_000).optional(),
});

export const listInvoicesQuerySchema = z.object({
  clinicId: id.optional(),
});

export const collectionQuerySchema = z.object({
  clinicId: id,
  date: isoDate,
});

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type OnlinePaymentInput = z.infer<typeof onlinePaymentSchema>;
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
export type CollectionQuery = z.infer<typeof collectionQuerySchema>;
