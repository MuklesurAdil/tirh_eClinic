import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { EmailModule } from '../email/email.module';
import { ClinicPlanController, ReportsController } from './reports.controller';
import { ReportScheduler } from './report.scheduler';
import { ReportsService } from './reports.service';

@Module({
  imports: [ClinicsModule, EmailModule],
  controllers: [ReportsController, ClinicPlanController],
  providers: [ReportsService, ReportScheduler],
  exports: [ReportsService],
})
export class ReportsModule {}
