import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ClinicPolicyService } from './clinic-policy.service';
import { ClinicScopeService } from './clinic-scope.service';
import { ClinicSettingsService } from './clinic-settings.service';
import { ClinicTypesController } from './clinic-types.controller';
import { ClinicTypesService } from './clinic-types.service';
import { ClinicsController } from './clinics.controller';
import { ClinicsService } from './clinics.service';
import { ModuleInterceptor } from './module.interceptor';

@Module({
  controllers: [ClinicsController, ClinicTypesController],
  providers: [
    ClinicsService,
    ClinicTypesService,
    ClinicSettingsService,
    ClinicScopeService,
    ClinicPolicyService,
    { provide: APP_INTERCEPTOR, useClass: ModuleInterceptor },
  ],
  exports: [ClinicScopeService, ClinicPolicyService, ClinicSettingsService, ClinicTypesService],
})
export class ClinicsModule {}
