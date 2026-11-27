import { ForbiddenException, Injectable } from '@nestjs/common';
import { todayInIst, type ClinicModule } from '@eclinic/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export function readModules(value: Prisma.JsonValue | null | undefined): Record<ClinicModule, boolean> {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return {
    appointments: raw.appointments !== false,
    queue: raw.queue !== false,
    records: raw.records !== false,
    consult: raw.consult !== false,
    billing: raw.billing !== false,
  };
}

@Injectable()
export class ClinicPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  async assertEnabled(clinicId: string, module: ClinicModule): Promise<void> {
    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId }, select: { modules: true } });
    if (!clinic) return;
    if (!readModules(clinic.modules)[module]) {
      throw new ForbiddenException({ message: 'This part of the clinic is switched off', code: 'MODULE_DISABLED' });
    }
  }

  /** Counts one SMS against the monthly cap. Returns false when the cap is already reached. */
  async tryConsumeSms(clinicId: string, now: Date = new Date()): Promise<boolean> {
    const period = todayInIst(now).slice(0, 7);
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ smsQuota: number | null; smsPeriod: string | null; smsSent: number }>>`
        SELECT "smsQuota", "smsPeriod", "smsSent" FROM clinics WHERE id = ${clinicId} FOR UPDATE
      `;
      const clinic = rows[0];
      if (!clinic) return false;
      if (clinic.smsQuota == null) return true;
      const sent = clinic.smsPeriod === period ? clinic.smsSent : 0;
      if (sent >= clinic.smsQuota) return false;
      await tx.clinic.update({ where: { id: clinicId }, data: { smsPeriod: period, smsSent: sent + 1 } });
      return true;
    });
  }
}
