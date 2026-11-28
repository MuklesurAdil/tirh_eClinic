import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  createAccountRequestSchema,
  createClinicSchema,
  setAvailabilitySchema,
  setConsultationFeeSchema,
  setSharePrescriptionsSchema,
  updateClinicProfileSchema,
  updateClinicSchema,
  type CreateAccountRequestInput,
  type CreateClinicInput,
  type SetAvailabilityInput,
  type SetConsultationFeeInput,
  type SetSharePrescriptionsInput,
  type UpdateClinicInput,
  type UpdateClinicProfileInput,
} from '@eclinic/shared';
import type { Request } from 'express';
import { CurrentUser, Public, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicSettingsService } from './clinic-settings.service';
import { ClinicsService } from './clinics.service';

@ApiTags('clinics')
@ApiBearerAuth()
@Controller('clinics')
export class ClinicsController {
  constructor(
    private readonly clinics: ClinicsService,
    private readonly settings: ClinicSettingsService,
  ) {}

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createClinicSchema)) dto: CreateClinicInput,
    @Req() req: Request,
  ) {
    return this.clinics.create(actor, dto, requestMeta(req));
  }

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.clinics.list(actor);
  }

  /** Active clinics with a published schedule. Declared before :id so it is not read as an id. */
  @Get('bookable')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  bookable() {
    return this.settings.bookable();
  }

  @Get(':id/public')
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  publicCard(@Param('id') id: string) {
    return this.settings.publicCard(id);
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  get(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.clinics.get(actor, id);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'ADMIN')
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateClinicSchema)) dto: UpdateClinicInput,
    @Req() req: Request,
  ) {
    return this.clinics.update(actor, id, dto, requestMeta(req));
  }

  /** Permanently removes a clinic and its clinic-scoped data. For clearing test clinics. */
  @Delete(':id')
  @HttpCode(204)
  @Roles('SUPER_ADMIN', 'ADMIN')
  remove(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.clinics.remove(actor, id, requestMeta(req));
  }

  @Post(':id/account-requests')
  @Roles('SUPER_ADMIN', 'ADMIN', 'STAFF')
  requestAccount(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createAccountRequestSchema)) dto: CreateAccountRequestInput,
    @Req() req: Request,
  ) {
    return this.clinics.requestAccount(actor, id, dto, requestMeta(req));
  }

  @Get(':id/account-requests')
  @Roles('SUPER_ADMIN', 'ADMIN', 'STAFF')
  listAccountRequests(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.clinics.listAccountRequests(actor, id);
  }

  @Patch(':id/profile')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  updateProfile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateClinicProfileSchema)) dto: UpdateClinicProfileInput,
    @Req() req: Request,
  ) {
    return this.settings.updateProfile(actor, id, dto, requestMeta(req));
  }

  @Put(':id/share-prescriptions')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  setShare(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setSharePrescriptionsSchema)) dto: SetSharePrescriptionsInput,
    @Req() req: Request,
  ) {
    return this.settings.setSharePrescriptions(actor, id, dto.sharePrescriptions, requestMeta(req));
  }

  /** The consultation fee is the owning doctor's decision, so no admin role is listed. */
  @Put(':id/consultation-fee')
  @Roles('DOCTOR')
  setFee(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setConsultationFeeSchema)) dto: SetConsultationFeeInput,
    @Req() req: Request,
  ) {
    return this.settings.setConsultationFee(actor, id, dto.feePaise, requestMeta(req));
  }

  @Get(':id/availability')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  availability(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.settings.getAvailability(actor, id);
  }

  @Put(':id/availability')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  setAvailability(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setAvailabilitySchema)) dto: SetAvailabilityInput,
    @Req() req: Request,
  ) {
    return this.settings.setAvailability(actor, id, dto, requestMeta(req));
  }
}
