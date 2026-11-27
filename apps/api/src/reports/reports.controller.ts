import { Body, Controller, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  clinicPlanSchema,
  clinicReportQuerySchema,
  type ClinicPlanInput,
  type ClinicReportQuery,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ClinicSettingsService } from '../clinics/clinic-settings.service';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('clinic')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  clinic(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(clinicReportQuerySchema)) query: ClinicReportQuery,
    @Req() req: Request,
  ) {
    return this.reports.clinic(actor, query, requestMeta(req));
  }

  @Get('clinic/export')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  clinicExport(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(clinicReportQuerySchema)) query: ClinicReportQuery,
    @Req() req: Request,
  ) {
    return this.reports.clinicExport(actor, query, requestMeta(req));
  }

  @Post('clinic/email')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  emailClinic(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(clinicReportQuerySchema)) query: ClinicReportQuery,
    @Req() req: Request,
  ) {
    return this.reports.emailClinic(actor, query, requestMeta(req));
  }

  @Get('platform')
  @Roles('SUPER_ADMIN', 'ADMIN')
  platform(@CurrentUser() actor: AuthenticatedUser, @Req() req: Request) {
    return this.reports.platform(actor, requestMeta(req));
  }

  @Get('platform/export')
  @Roles('SUPER_ADMIN', 'ADMIN')
  platformExport(@CurrentUser() actor: AuthenticatedUser, @Req() req: Request) {
    return this.reports.platformExport(actor, requestMeta(req));
  }
}

@ApiTags('clinics')
@ApiBearerAuth()
@Controller('clinics')
export class ClinicPlanController {
  constructor(private readonly settings: ClinicSettingsService) {}

  @Put(':id/plan')
  @Roles('SUPER_ADMIN', 'ADMIN')
  plan(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(clinicPlanSchema)) body: ClinicPlanInput,
    @Req() req: Request,
  ) {
    return this.settings.setPlan(actor, id, body, requestMeta(req));
  }
}
