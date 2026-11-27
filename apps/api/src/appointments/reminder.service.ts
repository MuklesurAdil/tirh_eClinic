import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentNotifier } from './appointment-notifier';

export const REMINDER_LEAD_HOURS = 24;
const POLL_MS = 60_000;

/**
 * Sends one SMS reminder for each booked appointment that starts within the
 * next 24 hours. Each appointment is claimed with a conditional update first, so
 * two API instances never send the same reminder twice.
 */
@Injectable()
export class ReminderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: AppointmentNotifier,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.runOnce().catch(() => this.logger.error('Reminder run failed'));
    }, POLL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce(now: Date = new Date()): Promise<number> {
    const horizon = new Date(now.getTime() + REMINDER_LEAD_HOURS * 60 * 60 * 1000);
    const due = await this.prisma.appointment.findMany({
      where: { status: 'BOOKED', reminderSentAt: null, startsAt: { gt: now, lte: horizon } },
      include: { clinic: { select: { id: true, name: true } }, patient: { select: { mobile: true } } },
      take: 200,
    });

    let sent = 0;
    for (const appointment of due) {
      const claimed = await this.prisma.appointment.updateMany({
        where: { id: appointment.id, status: 'BOOKED', reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (claimed.count !== 1) continue;
      if (await this.notifier.reminder(appointment)) {
        sent += 1;
      } else {
        await this.prisma.appointment.update({ where: { id: appointment.id }, data: { reminderSentAt: null } });
      }
    }
    return sent;
  }
}
