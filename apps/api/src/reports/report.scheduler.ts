import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ReportsService } from './reports.service';

const POLL_MS = 60 * 60 * 1000;

/** Sends the previous day's clinic report once each IST morning. */
@Injectable()
export class ReportScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReportScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly reports: ReportsService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.reports.sendScheduled().catch(() => this.logger.error('Scheduled report failed'));
    }, POLL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
