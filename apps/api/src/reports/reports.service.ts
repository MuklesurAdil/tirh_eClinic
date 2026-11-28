import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { addDaysToDate, istToUtc, todayInIst, utcToIst, type ClinicReportQuery } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { PrismaService } from '../prisma/prisma.service';
import { markAudit } from '../records/record-helpers';
import { buildSpreadsheet } from './spreadsheet';

const MAX_RANGE_DAYS = 366;
const INACTIVE_DAYS = 90;

export type ClinicReport = {
  clinicId: string;
  clinicName: string;
  from: string;
  to: string;
  visits: number;
  revenuePaise: number;
  attended: number;
  noShows: number;
  cancelled: number;
  newPatients: number;
  returningPatients: number;
  inactivePatients: number;
};

function rangeOf(from: string, to: string) {
  if (addDaysToDate(from, MAX_RANGE_DAYS) < to) {
    throw new BadRequestException({ message: 'Choose a range of a year or less', code: 'RANGE_TOO_LONG' });
  }
  return { gte: istToUtc(from, 0), lt: istToUtc(addDaysToDate(to, 1), 0) };
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  async clinic(actor: AuthenticatedUser, query: ClinicReportQuery, meta: RequestMeta): Promise<ClinicReport> {
    await this.assertCanRead(actor, query.clinicId);
    const report = await this.buildClinic(query.clinicId, query.from, query.to);
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      markAudit(meta, actor, { action: 'CLINIC_REPORT_VIEW', entityType: 'Clinic', entityId: query.clinicId, clinicId: query.clinicId, read: true });
    }
    return report;
  }

  async clinicExport(actor: AuthenticatedUser, query: ClinicReportQuery, meta: RequestMeta) {
    const report = await this.clinic(actor, query, meta);
    const xml = buildSpreadsheet('Clinic', [
      ['Clinic', report.clinicName],
      ['From', report.from],
      ['To', report.to],
      ['Visits', report.visits],
      ['Revenue paise', report.revenuePaise],
      ['Attended', report.attended],
      ['No-shows', report.noShows],
      ['Cancelled', report.cancelled],
      ['New patients', report.newPatients],
      ['Returning patients', report.returningPatients],
      ['Inactive patients', report.inactivePatients],
    ]);
    return { fileName: `clinic-${report.from}.xls`, contentType: 'application/vnd.ms-excel', base64: Buffer.from(xml).toString('base64') };
  }

  async emailClinic(actor: AuthenticatedUser, query: ClinicReportQuery, meta: RequestMeta) {
    const report = await this.clinic(actor, query, meta);
    const clinic = await this.prisma.clinic.findUniqueOrThrow({
      where: { id: query.clinicId },
      select: { owner: { select: { email: true, name: true } } },
    });
    if (!clinic.owner?.email) throw new BadRequestException({ message: 'The doctor has no email address', code: 'NO_EMAIL' });
    await this.email.send({ to: clinic.owner.email, subject: `Clinic report ${report.from} to ${report.to}`, text: this.letter(report) });
    markAudit(meta, actor, { action: 'CLINIC_REPORT_EMAIL', entityType: 'Clinic', entityId: query.clinicId, clinicId: query.clinicId });
    return { sent: true };
  }

  async platform(actor: AuthenticatedUser, meta: RequestMeta) {
    this.assertPlatform(actor);
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [clinics, activeClinics, doctors, activeDoctors, roles, recent] = await Promise.all([
      this.prisma.clinic.count(),
      this.prisma.clinic.count({ where: { isActive: true } }),
      this.prisma.user.count({ where: { role: { name: 'DOCTOR' } } }),
      this.prisma.user.count({ where: { role: { name: 'DOCTOR' }, isActive: true } }),
      this.prisma.user.groupBy({ by: ['roleId'], _count: { _all: true } }),
      this.prisma.session.findMany({
        where: { revokedAt: null, lastActivityAt: { gte: since } },
        select: { userId: true },
        distinct: ['userId'],
      }),
    ]);
    const roleRows = await this.prisma.role.findMany({ select: { id: true, name: true } });
    const usersByRole: Record<string, number> = {};
    for (const role of roleRows) {
      usersByRole[role.name] = roles.find((row) => row.roleId === role.id)?._count._all ?? 0;
    }
    markAudit(meta, actor, { action: 'PLATFORM_REPORT_VIEW', entityType: 'Platform', read: true });
    return {
      clinics,
      activeClinics,
      doctors,
      activeDoctors,
      usersByRole,
      activeUsers30d: recent.length,
    };
  }

  async platformExport(actor: AuthenticatedUser, meta: RequestMeta) {
    const report = await this.platform(actor, meta);
    const rows: Array<Array<string | number>> = [
      ['Clinics', report.clinics],
      ['Active clinics', report.activeClinics],
      ['Doctors', report.doctors],
      ['Active doctors', report.activeDoctors],
      ['Active users in 30 days', report.activeUsers30d],
    ];
    for (const [role, count] of Object.entries(report.usersByRole)) rows.push([role, count]);
    const xml = buildSpreadsheet('Platform', rows);
    return { fileName: 'platform-report.xls', contentType: 'application/vnd.ms-excel', base64: Buffer.from(xml).toString('base64') };
  }

  /** Emails yesterday's clinic report to each owning doctor, once per IST day. */
  async sendScheduled(now: Date = new Date()): Promise<number> {
    const today = todayInIst(now);
    const yesterday = addDaysToDate(today, -1);
    const notSentToday = [{ reportSentOn: null }, { reportSentOn: { not: today } }];
    const clinics = await this.prisma.clinic.findMany({
      where: { isActive: true, owner: { email: { not: null } }, OR: notSentToday },
      select: { id: true, owner: { select: { email: true } } },
      take: 200,
    });
    let sent = 0;
    for (const clinic of clinics) {
      const claimed = await this.prisma.clinic.updateMany({
        where: { id: clinic.id, OR: notSentToday },
        data: { reportSentOn: today },
      });
      if (claimed.count !== 1 || !clinic.owner?.email) continue;
      const report = await this.buildClinic(clinic.id, yesterday, yesterday);
      await this.email.send({
        to: clinic.owner.email,
        subject: `Daily clinic report ${yesterday}`,
        text: this.letter(report),
      });
      sent += 1;
    }
    return sent;
  }

  private async buildClinic(clinicId: string, from: string, to: string, now: Date = new Date()): Promise<ClinicReport> {
    const range = rangeOf(from, to);
    const clinic = await this.prisma.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { name: true } });
    const [visits, revenue, appointments, inRange, earlier] = await Promise.all([
      this.prisma.visit.count({ where: { clinicId, visitedAt: range } }),
      this.prisma.payment.aggregate({ where: { clinicId, createdAt: range }, _sum: { amountPaise: true } }),
      this.prisma.appointment.findMany({
        where: { clinicId, startsAt: range },
        select: { status: true, startsAt: true, visit: { select: { id: true } } },
      }),
      this.prisma.visit.findMany({ where: { clinicId, visitedAt: range }, select: { recordId: true } }),
      this.prisma.visit.findMany({
        where: { clinicId, visitedAt: { lt: range.gte } },
        select: { recordId: true },
        distinct: ['recordId'],
      }),
    ]);
    const seenBefore = new Set(earlier.map((row) => row.recordId));
    const inPeriod = new Set(inRange.map((row) => row.recordId));
    let returningPatients = 0;
    for (const recordId of inPeriod) if (seenBefore.has(recordId)) returningPatients += 1;
    const inactivePatients = await this.inactiveCount(clinicId, now);
    return {
      clinicId,
      clinicName: clinic.name,
      from,
      to,
      visits,
      revenuePaise: revenue._sum.amountPaise ?? 0,
      attended: appointments.filter((row) => row.visit).length,
      noShows: appointments.filter((row) => {
        if (row.status === 'NO_SHOW') return true;
        // Same-day BOOKED is not a no-show yet (doctor may still see the patient).
        return row.status === 'BOOKED' && !row.visit && utcToIst(row.startsAt).date < todayInIst(now);
      }).length,
      cancelled: appointments.filter((row) => row.status === 'CANCELLED').length,
      newPatients: inPeriod.size - returningPatients,
      returningPatients,
      inactivePatients,
    };
  }

  private async inactiveCount(clinicId: string, now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - INACTIVE_DAYS * 24 * 60 * 60 * 1000);
    const grouped = await this.prisma.visit.groupBy({
      by: ['recordId'],
      where: { clinicId },
      _max: { visitedAt: true },
    });
    const stale = grouped.filter((row) => row._max.visitedAt && row._max.visitedAt < cutoff).map((row) => row.recordId);
    if (stale.length === 0) return 0;
    const upcoming = await this.prisma.appointment.findMany({
      where: { clinicId, recordId: { in: stale }, status: 'BOOKED', startsAt: { gte: now } },
      select: { recordId: true },
      distinct: ['recordId'],
    });
    return stale.length - upcoming.length;
  }

  private letter(report: ClinicReport): string {
    return [
      `${report.clinicName}`,
      `${report.from} to ${report.to}`,
      `Visits: ${report.visits}`,
      `Revenue paise: ${report.revenuePaise}`,
      `Attended: ${report.attended}`,
      `No-shows: ${report.noShows}`,
      `Cancelled: ${report.cancelled}`,
      `New patients: ${report.newPatients}`,
      `Returning patients: ${report.returningPatients}`,
      `Inactive patients (no visit in ${INACTIVE_DAYS} days): ${report.inactivePatients}`,
    ].join('\n');
  }

  private async assertCanRead(actor: AuthenticatedUser, clinicId: string) {
    if (actor.role === 'PATIENT' || actor.role === 'STAFF') {
      throw new ForbiddenException({ message: 'You cannot view this report', code: 'ROLE_FORBIDDEN' });
    }
    await this.scope.assertCanAccess(actor, clinicId);
  }

  private assertPlatform(actor: AuthenticatedUser) {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException({ message: 'You cannot view the platform report', code: 'ROLE_FORBIDDEN' });
    }
  }
}
