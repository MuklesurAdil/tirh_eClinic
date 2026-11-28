import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { AppointmentsModule } from './appointments/appointments.module';
import { BillingModule } from './billing/billing.module';
import { AuditModule } from './audit/audit.module';
import { EmailModule } from './email/email.module';
import { ExportModule } from './export/export.module';
import { AuthModule } from './auth/auth.module';
import { ClinicsModule } from './clinics/clinics.module';
import { HealthController } from './health.controller';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { ConsultationsModule } from './consultations/consultations.module';
import { MedicinesModule } from './medicines/medicines.module';
import { PrescriptionsModule } from './prescriptions/prescriptions.module';
import { QueueModule } from './queue/queue.module';
import { ReportsModule } from './reports/reports.module';
import { RecordsModule } from './records/records.module';
import { UsersModule } from './users/users.module';
import { VideoModule } from './video/video.module';

const throttleImports = process.env.NODE_ENV === 'test' ? [] : [ThrottlerModule.forRoot([{ ttl: 60000, limit: 60 }])];
const throttleProviders = process.env.NODE_ENV === 'test' ? [] : [{ provide: APP_GUARD, useClass: ThrottlerGuard }];

@Module({
  imports: [
    PrismaModule,
    PaymentsModule,
    AuditModule,
    EmailModule,
    ExportModule,
    AuthModule,
    ClinicsModule,
    UsersModule,
    AppointmentsModule,
    QueueModule,
    RecordsModule,
    VideoModule,
    ConsultationsModule,
    MedicinesModule,
    PrescriptionsModule,
    BillingModule,
    ReportsModule,
    ...throttleImports,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }, ...throttleProviders],
})
export class AppModule {}
