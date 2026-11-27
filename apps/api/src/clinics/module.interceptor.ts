import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { CLINIC_MODULES, type ClinicModule } from '@eclinic/shared';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicPolicyService } from './clinic-policy.service';

const PREFIXES: Array<[string, ClinicModule]> = [
  ['/appointments', 'appointments'],
  ['/queue', 'queue'],
  ['/records', 'records'],
  ['/visits', 'records'],
  ['/case-forms', 'records'],
  ['/attachments', 'records'],
  ['/consultations', 'consult'],
  ['/prescriptions', 'consult'],
  ['/medicines', 'consult'],
  ['/invoices', 'billing'],
  ['/billing', 'billing'],
];

function moduleFor(path: string): ClinicModule | null {
  const match = PREFIXES.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return match ? match[1] : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Blocks doctor, staff, and patient use of a clinic module an admin has switched off. */
@Injectable()
export class ModuleInterceptor implements NestInterceptor {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ClinicPolicyService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<Request>();
    const actor = request.user as AuthenticatedUser | undefined;
    const module = moduleFor(request.path);
    if (!actor || !module || actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') return next.handle();
    if (!CLINIC_MODULES.includes(module)) return next.handle();
    const clinicId = await this.clinicId(request);
    if (!clinicId) return next.handle();
    await this.policy.assertEnabled(clinicId, module);
    return next.handle();
  }

  private async clinicId(request: Request): Promise<string | null> {
    const body = request.body as Record<string, unknown> | undefined;
    const direct = text(body?.clinicId) || text(request.query.clinicId);
    if (direct) return direct;
    const path = request.path;
    const piece = (prefix: string) => {
      if (!path.startsWith(prefix)) return null;
      const id = path.slice(prefix.length).split('/').filter(Boolean)[0];
      return id && !['slots', 'public-slots', 'join', 'waiting', 'bookable', 'search', 'favourites', 'recent', 'starter', 'templates'].includes(id) ? id : null;
    };

    const queueClinic = piece('/queue/clinics/');
    if (queueClinic) return queueClinic;
    const tokenId = piece('/queue/tokens/');
    if (tokenId) return (await this.prisma.queueToken.findUnique({ where: { id: tokenId }, select: { clinicId: true } }))?.clinicId ?? null;

    if (path === '/consultations/join') {
      const appointmentId = text(body?.appointmentId);
      if (!appointmentId) return null;
      return (await this.prisma.appointment.findUnique({ where: { id: appointmentId }, select: { clinicId: true } }))?.clinicId ?? null;
    }
    const consultId = piece('/consultations/');
    if (consultId) return (await this.prisma.consultation.findUnique({ where: { id: consultId }, select: { clinicId: true } }))?.clinicId ?? null;

    if (request.method === 'POST' && path === '/invoices') {
      const appointmentId = text(body?.appointmentId);
      if (!appointmentId) return null;
      return (await this.prisma.appointment.findUnique({ where: { id: appointmentId }, select: { clinicId: true } }))?.clinicId ?? null;
    }
    const invoiceId = piece('/invoices/');
    if (invoiceId) return (await this.prisma.invoice.findUnique({ where: { id: invoiceId }, select: { clinicId: true } }))?.clinicId ?? null;

    const visitId = piece('/visits/');
    if (visitId) return (await this.prisma.visit.findUnique({ where: { id: visitId }, select: { clinicId: true } }))?.clinicId ?? null;

    if (request.method === 'POST' && path === '/prescriptions') {
      const id = text(body?.visitId);
      if (!id) return null;
      return (await this.prisma.visit.findUnique({ where: { id }, select: { clinicId: true } }))?.clinicId ?? null;
    }
    const prescriptionId = piece('/prescriptions/');
    if (prescriptionId) {
      return (await this.prisma.prescription.findUnique({ where: { id: prescriptionId }, select: { clinicId: true } }))?.clinicId ?? null;
    }
    const appointmentId = piece('/appointments/');
    if (appointmentId) {
      return (await this.prisma.appointment.findUnique({ where: { id: appointmentId }, select: { clinicId: true } }))?.clinicId ?? null;
    }
    return null;
  }
}
