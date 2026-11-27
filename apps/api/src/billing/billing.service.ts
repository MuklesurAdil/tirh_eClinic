import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PERMISSIONS, istToUtc, type CollectionQuery, type CreateInvoiceInput, type ListInvoicesQuery, type OnlinePaymentInput, type RecordPaymentInput } from '@eclinic/shared';
import { InvoiceStatus, PaymentMode, Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { RequestMeta } from '../common/request-meta';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { PrismaService } from '../prisma/prisma.service';
import { markAudit } from '../records/record-helpers';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage-provider';
import { buildReceiptPdf } from './receipt-pdf';

const invoiceInclude = {
  clinic: { select: { id: true, name: true, address: true } },
  patient: { select: { id: true, name: true } },
  record: { select: { id: true, name: true, kind: true } },
  appointment: { select: { id: true, startsAt: true, status: true } },
  payments: { include: { receivedBy: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.InvoiceInclude;

type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

function paidOf(row: { payments: { amountPaise: number }[]; feePaise: number }) {
  const paidPaise = row.payments.reduce((sum, payment) => sum + payment.amountPaise, 0);
  return { paidPaise, duePaise: Math.max(0, row.feePaise - paidPaise) };
}

function statusFor(paidPaise: number, feePaise: number): InvoiceStatus {
  if (paidPaise <= 0) return 'OPEN';
  if (paidPaise >= feePaise) return 'PAID';
  return 'PARTIAL';
}

function present(row: InvoiceRow) {
  const { paidPaise, duePaise } = paidOf(row);
  return {
    id: row.id,
    clinicId: row.clinicId,
    clinicName: row.clinic.name,
    appointmentId: row.appointmentId,
    appointmentStartsAt: row.appointment.startsAt.toISOString(),
    visitId: row.visitId,
    recordId: row.recordId,
    recordName: row.record?.kind === 'DEPENDENT' ? row.record.name : row.patient.name,
    patientId: row.patientId,
    patientName: row.patient.name,
    feePaise: row.feePaise,
    paidPaise,
    duePaise,
    status: row.status,
    hasReceipt: Boolean(row.receiptKey),
    issuedAt: row.issuedAt.toISOString(),
    payments: row.payments.map((payment) => ({
      id: payment.id,
      mode: payment.mode,
      amountPaise: payment.amountPaise,
      reference: payment.reference,
      receivedAt: payment.createdAt.toISOString(),
      receivedByName: payment.receivedBy.name,
    })),
  };
}

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
  ) {}

  async create(actor: AuthenticatedUser, input: CreateInvoiceInput, meta: RequestMeta) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: input.appointmentId },
      include: { clinic: true, visit: { select: { id: true } } },
    });
    if (!appointment) throw new NotFoundException({ message: 'Appointment not found', code: 'APPOINTMENT_NOT_FOUND' });
    await this.assertCanCollect(actor, appointment.clinicId);
    if (appointment.status !== 'BOOKED') {
      throw new BadRequestException({ message: 'Only a booked appointment can be invoiced', code: 'APPOINTMENT_CLOSED' });
    }
    const fee = appointment.clinic.consultationFeePaise;
    if (fee == null || fee <= 0) {
      throw new BadRequestException({ message: 'Set the consultation fee before invoicing', code: 'FEE_NOT_SET' });
    }
    const existing = await this.prisma.invoice.findUnique({ where: { appointmentId: appointment.id } });
    if (existing) throw new ConflictException({ message: 'This appointment already has an invoice', code: 'INVOICE_EXISTS' });

    const created = await this.prisma.invoice.create({
      data: {
        clinicId: appointment.clinicId,
        appointmentId: appointment.id,
        visitId: appointment.visit?.id,
        recordId: appointment.recordId,
        patientId: appointment.patientId,
        doctorId: appointment.doctorId,
        createdById: actor.id,
        feePaise: fee,
      },
      include: invoiceInclude,
    });
    markAudit(meta, actor, { action: 'INVOICE_CREATE', entityType: 'Invoice', entityId: created.id, clinicId: created.clinicId });
    return present(created);
  }

  async list(actor: AuthenticatedUser, query: ListInvoicesQuery, meta: RequestMeta) {
    const where = await this.listWhere(actor, query.clinicId);
    const rows = await this.prisma.invoice.findMany({
      where,
      include: invoiceInclude,
      orderBy: { issuedAt: 'desc' },
      take: 200,
    });
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      markAudit(meta, actor, { action: 'INVOICE_LIST_VIEW', entityType: 'Invoice', clinicId: query.clinicId ?? null, read: true });
    }
    return rows.map(present);
  }

  async get(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.loadVisible(actor, id);
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      markAudit(meta, actor, { action: 'INVOICE_VIEW', entityType: 'Invoice', entityId: row.id, clinicId: row.clinicId, read: true });
    }
    return present(row);
  }

  async recordPayment(actor: AuthenticatedUser, id: string, input: RecordPaymentInput, meta: RequestMeta) {
    const visible = await this.loadVisible(actor, id);
    await this.assertCanCollect(actor, visible.clinicId);
    await this.applyPayment(id, {
      mode: input.mode,
      amountPaise: input.amountPaise,
      reference: input.reference?.trim() || null,
      receivedById: actor.id,
      providerRef: null,
    });
    markAudit(meta, actor, { action: 'PAYMENT_RECORDED', entityType: 'Invoice', entityId: id, clinicId: visible.clinicId });
    await this.refreshReceipt(id);
    return present(await this.reload(id));
  }

  async payOnline(actor: AuthenticatedUser, id: string, input: OnlinePaymentInput, meta: RequestMeta) {
    if (actor.role !== 'PATIENT') {
      throw new ForbiddenException({ message: 'Only the patient can pay online', code: 'PATIENT_ONLY' });
    }
    const visible = await this.loadVisible(actor, id);
    const due = paidOf(visible).duePaise;
    if (due <= 0) throw new BadRequestException({ message: 'This invoice is already paid', code: 'INVOICE_SETTLED' });
    const amount = input.amountPaise ?? due;
    if (amount > due) throw new BadRequestException({ message: 'That is more than the amount due', code: 'PAYMENT_EXCEEDS_DUE' });
    const charge = await this.payments.charge({ invoiceId: id, amountPaise: amount, patientId: actor.id });
    await this.applyPayment(id, {
      mode: 'ONLINE',
      amountPaise: amount,
      reference: null,
      receivedById: actor.id,
      providerRef: charge.providerRef,
    });
    markAudit(meta, actor, { action: 'PAYMENT_ONLINE', entityType: 'Invoice', entityId: id, clinicId: visible.clinicId });
    await this.refreshReceipt(id);
    return present(await this.reload(id));
  }

  async receipt(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.loadVisible(actor, id);
    if (row.payments.length === 0) {
      throw new BadRequestException({ message: 'Record a payment before downloading a receipt', code: 'RECEIPT_NOT_READY' });
    }
    if (!row.receiptKey) await this.refreshReceipt(id);
    const fresh = await this.reload(id);
    if (!fresh.receiptKey) throw new BadRequestException({ message: 'The receipt is not ready', code: 'RECEIPT_NOT_READY' });
    const signed = await this.storage.createDownloadUrl({
      key: fresh.receiptKey,
      fileName: `receipt-${fresh.id}.pdf`,
      contentType: 'application/pdf',
    });
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      markAudit(meta, actor, { action: 'RECEIPT_DOWNLOAD', entityType: 'Invoice', entityId: id, clinicId: row.clinicId, read: true });
    }
    return signed;
  }

  async collections(actor: AuthenticatedUser, query: CollectionQuery, meta: RequestMeta) {
    await this.assertCanReadClinic(actor, query.clinicId);
    const from = istToUtc(query.date, 0);
    const to = istToUtc(query.date, 24 * 60);
    const payments = await this.prisma.payment.findMany({
      where: { clinicId: query.clinicId, createdAt: { gte: from, lt: to } },
      select: { mode: true, amountPaise: true },
    });
    const byMode = { CASH: 0, CARD: 0, UPI: 0, ONLINE: 0 };
    for (const payment of payments) byMode[payment.mode] += payment.amountPaise;
    const totalPaise = payments.reduce((sum, payment) => sum + payment.amountPaise, 0);
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      markAudit(meta, actor, { action: 'COLLECTION_VIEW', entityType: 'Clinic', entityId: query.clinicId, clinicId: query.clinicId, read: true });
    }
    return { clinicId: query.clinicId, date: query.date, count: payments.length, totalPaise, byMode };
  }

  private async applyPayment(
    id: string,
    input: { mode: PaymentMode; amountPaise: number; reference: string | null; receivedById: string; providerRef: string | null },
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id} FOR UPDATE`;
      const current = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { payments: true } });
      const due = paidOf(current).duePaise;
      if (due <= 0) throw new BadRequestException({ message: 'This invoice is already paid', code: 'INVOICE_SETTLED' });
      if (input.amountPaise > due) {
        throw new BadRequestException({ message: 'That is more than the amount due', code: 'PAYMENT_EXCEEDS_DUE' });
      }
      await tx.payment.create({
        data: {
          invoiceId: id,
          clinicId: current.clinicId,
          mode: input.mode,
          amountPaise: input.amountPaise,
          reference: input.reference,
          providerRef: input.providerRef,
          receivedById: input.receivedById,
        },
      });
      const paid = current.feePaise - due + input.amountPaise;
      await tx.invoice.update({ where: { id }, data: { status: statusFor(paid, current.feePaise) } });
    });
  }

  private async refreshReceipt(id: string) {
    const row = await this.reload(id);
    if (row.payments.length === 0) return;
    const pdf = await buildReceiptPdf({
      clinicName: row.clinic.name,
      clinicAddress: row.clinic.address,
      invoiceId: row.id,
      issuedAt: row.issuedAt,
      patientName: row.record?.kind === 'DEPENDENT' && row.record.name ? row.record.name : row.patient.name,
      feePaise: row.feePaise,
      payments: row.payments.map((payment) => ({
        mode: payment.mode,
        amountPaise: payment.amountPaise,
        reference: payment.reference,
        at: payment.createdAt,
      })),
    });
    const key = `clinics/${row.clinicId}/receipts/${row.id}/${randomUUID()}`;
    await this.storage.putObject({ key, contentType: 'application/pdf', body: pdf });
    if (row.receiptKey) await this.storage.remove(row.receiptKey).catch(() => undefined);
    await this.prisma.invoice.update({ where: { id }, data: { receiptKey: key } });
  }

  private async assertCanCollect(actor: AuthenticatedUser, clinicId: string) {
    if (actor.role !== 'DOCTOR' && actor.role !== 'STAFF') {
      throw new ForbiddenException({ message: 'You can view invoices but not change them', code: 'BILLING_READ_ONLY' });
    }
    await this.scope.assertCanAccess(actor, clinicId);
    if (actor.role === 'STAFF' && !actor.permissions.includes(PERMISSIONS.BILLING)) {
      throw new ForbiddenException({ message: 'The doctor has not given you billing access', code: 'BILLING_NOT_DELEGATED' });
    }
  }

  private async assertCanReadClinic(actor: AuthenticatedUser, clinicId: string) {
    if (actor.role === 'PATIENT') throw new ForbiddenException({ message: 'You cannot view clinic collections', code: 'ROLE_FORBIDDEN' });
    await this.scope.assertCanAccess(actor, clinicId);
    if (actor.role === 'STAFF' && !actor.permissions.includes(PERMISSIONS.BILLING)) {
      throw new ForbiddenException({ message: 'The doctor has not given you billing access', code: 'BILLING_NOT_DELEGATED' });
    }
  }

  private async listWhere(actor: AuthenticatedUser, clinicId?: string): Promise<Prisma.InvoiceWhereInput> {
    if (actor.role === 'PATIENT') return { patientId: actor.id, ...(clinicId ? { clinicId } : {}) };
    if (clinicId) {
      await this.assertCanReadClinic(actor, clinicId);
      return { clinicId };
    }
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') return {};
    if (actor.role === 'DOCTOR') return { clinic: { ownerId: actor.id } };
    if (!actor.permissions.includes(PERMISSIONS.BILLING)) {
      throw new ForbiddenException({ message: 'The doctor has not given you billing access', code: 'BILLING_NOT_DELEGATED' });
    }
    return { clinic: { members: { some: { userId: actor.id } } } };
  }

  private async loadVisible(actor: AuthenticatedUser, id: string): Promise<InvoiceRow> {
    const row = await this.prisma.invoice.findUnique({ where: { id }, include: invoiceInclude });
    if (!row) throw new NotFoundException({ message: 'Invoice not found', code: 'INVOICE_NOT_FOUND' });
    if (actor.role === 'PATIENT') {
      if (row.patientId !== actor.id) throw new NotFoundException({ message: 'Invoice not found', code: 'INVOICE_NOT_FOUND' });
      return row;
    }
    await this.assertCanReadClinic(actor, row.clinicId);
    return row;
  }

  private reload(id: string) {
    return this.prisma.invoice.findUniqueOrThrow({ where: { id }, include: invoiceInclude });
  }
}
