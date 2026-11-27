import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeIndianMobile, todayInIst, type CreateQueueTokenInput } from '@eclinic/shared';
import { readModules } from '../clinics/clinic-policy.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';

const tokenInclude = { patient: { select: { id: true, name: true } } } satisfies Prisma.QueueTokenInclude;
type TokenRow = Prisma.QueueTokenGetPayload<{ include: typeof tokenInclude }>;

function dateOnly(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

@Injectable()
export class QueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
  ) {}

  async issueToken(actor: AuthenticatedUser, clinicId: string, dto: CreateQueueTokenInput, meta: RequestMeta) {
    const clinic = await this.scope.assertCanAccess(actor, clinicId);
    if (!clinic.isActive) {
      throw new ConflictException({ message: 'This clinic is not active', code: 'CLINIC_INACTIVE' });
    }

    let patientId: string | null = null;
    let walkInName: string | null = null;
    let walkInMobile: string | null = null;
    if (dto.patientId) {
      const patient = await this.prisma.user.findFirst({
        where: { id: dto.patientId, isActive: true, role: { name: 'PATIENT' } },
        select: { id: true },
      });
      if (!patient) throw new NotFoundException({ message: 'Patient not found', code: 'PATIENT_NOT_FOUND' });
      patientId = patient.id;
    } else {
      walkInName = dto.walkInName?.trim() ?? null;
      if (dto.walkInMobile?.trim()) {
        walkInMobile = normalizeIndianMobile(dto.walkInMobile);
        if (!walkInMobile) {
          throw new BadRequestException({ message: 'Enter a valid mobile number', code: 'INVALID_MOBILE' });
        }
      }
    }

    const queueDate = dateOnly(todayInIst());
    const token = await this.withClinicLock(clinicId, async (tx) => {
      const last = await tx.queueToken.aggregate({ where: { clinicId, queueDate }, _max: { number: true } });
      return tx.queueToken.create({
        data: {
          clinicId,
          queueDate,
          number: (last._max.number ?? 0) + 1,
          patientId,
          walkInName,
          walkInMobile,
          createdById: actor.id,
        },
        include: tokenInclude,
      });
    });

    this.audit(meta, actor, 'QUEUE_TOKEN_ISSUE', token.id, clinicId);
    return this.presentToken(token);
  }

  async snapshot(actor: AuthenticatedUser, clinicId: string, date: string | undefined, meta: RequestMeta) {
    await this.scope.assertCanAccess(actor, clinicId);
    const day = date ?? todayInIst();
    const result = await this.readSnapshot(this.prisma, clinicId, day);
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      meta.hint.read = true;
      meta.hint.action = 'QUEUE_VIEW';
      meta.hint.actorId = actor.id;
      meta.hint.entityType = 'Clinic';
      meta.hint.entityId = clinicId;
      meta.hint.clinicId = clinicId;
    }
    return result;
  }

  /** Waiting-room display. Token numbers only, so it can sit on a screen without a login. */
  async board(clinicId: string) {
    const clinic = await this.prisma.clinic.findFirst({
      where: { id: clinicId, isActive: true },
      select: { id: true, name: true, modules: true },
    });
    if (!clinic || !readModules(clinic.modules).queue) {
      throw new NotFoundException({ message: 'Clinic not found', code: 'CLINIC_NOT_FOUND' });
    }
    const snapshot = await this.readSnapshot(this.prisma, clinic.id, todayInIst());
    return {
      clinicName: clinic.name,
      nowServing: snapshot.nowServing?.number ?? null,
      next: snapshot.next?.number ?? null,
      waitingCount: snapshot.waitingCount,
      estimatedWaitMinutes: snapshot.next?.estimatedWaitMinutes ?? 0,
    };
  }

  /** Finishes whoever is in consultation, then calls the lowest waiting token. */
  async callNext(actor: AuthenticatedUser, clinicId: string, meta: RequestMeta) {
    await this.scope.assertCanAccess(actor, clinicId);
    const day = todayInIst();
    const queueDate = dateOnly(day);
    const now = new Date();
    const { snapshot, calledId } = await this.withClinicLock(clinicId, async (tx) => {
      await tx.queueToken.updateMany({
        where: { clinicId, queueDate, status: 'IN_CONSULTATION' },
        data: { status: 'DONE', completedAt: now },
      });
      const next = await tx.queueToken.findFirst({
        where: { clinicId, queueDate, status: 'WAITING' },
        orderBy: { number: 'asc' },
      });
      if (next) {
        await tx.queueToken.update({ where: { id: next.id }, data: { status: 'IN_CONSULTATION', calledAt: now } });
      }
      return { snapshot: await this.readSnapshot(tx, clinicId, day), calledId: next?.id ?? null };
    });
    this.audit(meta, actor, 'QUEUE_CALL_NEXT', calledId, clinicId);
    return snapshot;
  }

  async complete(actor: AuthenticatedUser, tokenId: string, meta: RequestMeta) {
    return this.transition(actor, tokenId, ['IN_CONSULTATION'], 'DONE', 'QUEUE_TOKEN_COMPLETE', meta);
  }

  async skip(actor: AuthenticatedUser, tokenId: string, meta: RequestMeta) {
    return this.transition(actor, tokenId, ['WAITING', 'IN_CONSULTATION'], 'SKIPPED', 'QUEUE_TOKEN_SKIP', meta);
  }

  private async transition(
    actor: AuthenticatedUser,
    tokenId: string,
    from: Array<'WAITING' | 'IN_CONSULTATION'>,
    to: 'DONE' | 'SKIPPED',
    action: string,
    meta: RequestMeta,
  ) {
    const token = await this.prisma.queueToken.findUnique({ where: { id: tokenId } });
    if (!token) throw new NotFoundException({ message: 'Token not found', code: 'TOKEN_NOT_FOUND' });
    await this.scope.assertCanAccess(actor, token.clinicId);

    const result = await this.withClinicLock(token.clinicId, (tx) =>
      tx.queueToken.updateMany({
        where: { id: token.id, status: { in: from } },
        data: { status: to, completedAt: new Date() },
      }),
    );
    if (result.count !== 1) {
      throw new ConflictException({ message: 'This token cannot be changed now', code: 'INVALID_STATE' });
    }
    this.audit(meta, actor, action, token.id, token.clinicId);
    return this.readSnapshot(this.prisma, token.clinicId, todayInIst());
  }

  private async readSnapshot(db: Prisma.TransactionClient | PrismaService, clinicId: string, date: string) {
    const rows = await db.queueToken.findMany({
      where: { clinicId, queueDate: dateOnly(date) },
      include: tokenInclude,
      orderBy: { number: 'asc' },
    });
    const windows = await db.doctorAvailability.findMany({ where: { clinicId }, select: { slotMinutes: true } });
    const slotMinutes = windows.length > 0 ? Math.min(...windows.map((window) => window.slotMinutes)) : 15;
    const pace = this.paceMinutes(rows, slotMinutes);
    let ahead = rows.some((row) => row.status === 'IN_CONSULTATION') ? 1 : 0;
    const tokens = rows.map((row) => {
      const token = this.presentToken(row);
      if (token.status !== 'WAITING') return { ...token, estimatedWaitMinutes: null as number | null };
      const estimatedWaitMinutes = ahead * pace;
      ahead += 1;
      return { ...token, estimatedWaitMinutes };
    });
    return {
      clinicId,
      date,
      minutesPerPatient: pace,
      nowServing: tokens.find((token) => token.status === 'IN_CONSULTATION') ?? null,
      next: tokens.find((token) => token.status === 'WAITING') ?? null,
      waitingCount: tokens.filter((token) => token.status === 'WAITING').length,
      tokens,
    };
  }

  /** Average of today's finished consults, otherwise the clinic's slot length. Clamped to 5–60 minutes. */
  private paceMinutes(rows: TokenRow[], slotMinutes: number): number {
    const samples = rows
      .filter((row) => row.status === 'DONE' && row.calledAt && row.completedAt)
      .map((row) => (row.completedAt!.getTime() - row.calledAt!.getTime()) / 60000)
      .filter((minutes) => minutes >= 1 && minutes <= 120);
    const base = samples.length > 0 ? Math.round(samples.reduce((sum, minutes) => sum + minutes, 0) / samples.length) : slotMinutes;
    return Math.min(60, Math.max(5, base));
  }

  private presentToken(row: TokenRow) {
    return {
      id: row.id,
      number: row.number,
      status: row.status,
      name: row.patient?.name ?? row.walkInName ?? '',
      isRegisteredPatient: Boolean(row.patientId),
      createdAt: row.createdAt.toISOString(),
      calledAt: row.calledAt ? row.calledAt.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    };
  }

  /** Serialises queue changes for one clinic so token numbers and transitions never race. */
  private withClinicLock<T>(clinicId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`queue:${clinicId}`}))`;
      return work(tx);
    });
  }

  private audit(meta: RequestMeta, actor: AuthenticatedUser, action: string, entityId: string | null, clinicId: string) {
    meta.hint.action = action;
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'QueueToken';
    meta.hint.entityId = entityId;
    meta.hint.clinicId = clinicId;
  }
}
