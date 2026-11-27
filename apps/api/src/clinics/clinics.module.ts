import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ClinicPolicyService } from './clinic-policy.service';
import { ClinicScopeService } from './clinic-scope.service';
import { ClinicSettingsService } from './clinic-settings.service';
import { ClinicsController } from './clinics.controller';
import { ClinicsService } from './clinics.service';
import { ModuleInterceptor } from './module.interceptor';

@Module({
  controllers: [ClinicsController],
  providers: [
    ClinicsService,
    ClinicSettingsService,
    ClinicScopeService,
    ClinicPolicyService,
    { provide: APP_INTERCEPTOR, useClass: ModuleInterceptor },
  ],
  exports: [ClinicScopeService, ClinicPolicyService, ClinicSettingsService],
})
export class ClinicsModule {}
