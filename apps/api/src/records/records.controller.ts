import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  createAllergySchema,
  createAttachmentSchema,
  createDependentSchema,
  createVisitSchema,
  createVitalsSchema,
  recordClinicQuerySchema,
  submitCaseFormSchema,
  timelineQuerySchema,
  updateRecordProfileSchema,
  updateVisitSchema,
  type CreateAllergyInput,
  type CreateAttachmentInput,
  type CreateDependentInput,
  type CreateVisitInput,
  type CreateVitalsInput,
  type RecordClinicQuery,
  type SubmitCaseFormInput,
  type TimelineQuery,
  type UpdateRecordProfileInput,
  type UpdateVisitInput,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AttachmentsService } from './attachments.service';
import { CaseFormsService } from './case-forms.service';
import { ClinicalService } from './clinical.service';
import { RecordsService } from './records.service';
import { TimelineService } from './timeline.service';

@ApiTags('records')
@ApiBearerAuth()
@Controller('records')
export class RecordsController {
  constructor(
    private readonly records: RecordsService,
    private readonly clinical: ClinicalService,
    private readonly attachments: AttachmentsService,
    private readonly timeline: TimelineService,
  ) {}

  /** The patient's own record and dependents. */
  @Get()
  @Roles('PATIENT')
  listMine(@CurrentUser() actor: AuthenticatedUser, @Req() req: Request) {
    return this.records.listMine(actor, requestMeta(req));
  }

  @Post('dependents')
  @Roles('PATIENT')
  createDependent(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createDependentSchema)) dto: CreateDependentInput,
    @Req() req: Request,
  ) {
    return this.records.createDependent(actor, dto, requestMeta(req));
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  get(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.records.get(actor, id, requestMeta(req));
  }

  @Patch(':id')
  @Roles('PATIENT')
  updateProfile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateRecordProfileSchema)) dto: UpdateRecordProfileInput,
    @Req() req: Request,
  ) {
    return this.records.updateProfile(actor, id, dto, requestMeta(req));
  }

  @Get(':id/timeline')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  getTimeline(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(timelineQuerySchema)) query: TimelineQuery,
    @Req() req: Request,
  ) {
    return this.timeline.timeline(actor, id, query, requestMeta(req));
  }

  @Get(':id/vitals')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  listVitals(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(recordClinicQuerySchema)) query: RecordClinicQuery,
    @Req() req: Request,
  ) {
    return this.clinical.listVitals(actor, id, query, requestMeta(req));
  }

  @Post(':id/vitals')
  @Roles('DOCTOR', 'STAFF')
  addVitals(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createVitalsSchema)) dto: CreateVitalsInput,
    @Req() req: Request,
  ) {
    return this.clinical.addVitals(actor, id, dto, requestMeta(req));
  }

  @Get(':id/allergies')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  listAllergies(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(recordClinicQuerySchema)) query: RecordClinicQuery,
    @Req() req: Request,
  ) {
    return this.clinical.listAllergies(actor, id, query, requestMeta(req));
  }

  @Post(':id/allergies')
  @Roles('DOCTOR', 'STAFF')
  addAllergy(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createAllergySchema)) dto: CreateAllergyInput,
    @Req() req: Request,
  ) {
    return this.clinical.addAllergy(actor, id, dto, requestMeta(req));
  }

  @Post(':id/allergies/:allergyId/resolve')
  @HttpCode(200)
  @Roles('DOCTOR', 'STAFF')
  resolveAllergy(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('allergyId') allergyId: string,
    @Req() req: Request,
  ) {
    return this.clinical.resolveAllergy(actor, id, allergyId, requestMeta(req));
  }

  @Get(':id/visits')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  listVisits(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(recordClinicQuerySchema)) query: RecordClinicQuery,
    @Req() req: Request,
  ) {
    return this.clinical.listVisits(actor, id, query, requestMeta(req));
  }

  @Post(':id/visits')
  @Roles('DOCTOR')
  createVisit(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createVisitSchema)) dto: CreateVisitInput,
    @Req() req: Request,
  ) {
    return this.clinical.createVisit(actor, id, dto, requestMeta(req));
  }

  @Get(':id/attachments')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  listAttachments(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(recordClinicQuerySchema)) query: RecordClinicQuery,
    @Req() req: Request,
  ) {
    return this.attachments.list(actor, id, query, requestMeta(req));
  }

  @Post(':id/attachments')
  @Roles('DOCTOR', 'STAFF', 'PATIENT')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  createAttachment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createAttachmentSchema)) dto: CreateAttachmentInput,
    @Req() req: Request,
  ) {
    return this.attachments.create(actor, id, dto, requestMeta(req));
  }
}

@ApiTags('visits')
@ApiBearerAuth()
@Controller('visits')
export class VisitsController {
  constructor(
    private readonly clinical: ClinicalService,
    private readonly caseForms: CaseFormsService,
  ) {}

  @Get(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  get(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.clinical.getVisit(actor, id, requestMeta(req));
  }

  @Patch(':id')
  @Roles('DOCTOR')
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateVisitSchema)) dto: UpdateVisitInput,
    @Req() req: Request,
  ) {
    return this.clinical.updateVisit(actor, id, dto, requestMeta(req));
  }

  @Get(':id/case-forms')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  listCaseForms(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.caseForms.listSubmissions(actor, id, requestMeta(req));
  }

  @Put(':id/case-forms/:templateId')
  @Roles('DOCTOR')
  submitCaseForm(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('templateId') templateId: string,
    @Body(new ZodValidationPipe(submitCaseFormSchema)) dto: SubmitCaseFormInput,
    @Req() req: Request,
  ) {
    return this.caseForms.submit(actor, id, templateId, dto.answers, requestMeta(req));
  }
}

@ApiTags('attachments')
@ApiBearerAuth()
@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post(':id/complete')
  @HttpCode(200)
  @Roles('DOCTOR', 'STAFF', 'PATIENT')
  complete(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.attachments.complete(actor, id, requestMeta(req));
  }

  @Get(':id/download')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  download(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.attachments.download(actor, id, requestMeta(req));
  }

  @Delete(':id')
  @Roles('DOCTOR', 'STAFF', 'PATIENT')
  remove(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.attachments.remove(actor, id, requestMeta(req));
  }
}
