import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  consultationClinicQuerySchema,
  consultationFileSchema,
  joinConsultationSchema,
  postConsultationMessageSchema,
  postSignalSchema,
  signalQuerySchema,
  type ConsultationClinicQuery,
  type ConsultationFileInput,
  type JoinConsultationInput,
  type PostConsultationMessageInput,
  type PostSignalInput,
  type SignalQuery,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ConsultationsService } from './consultations.service';

@ApiTags('consultations')
@ApiBearerAuth()
@Controller('consultations')
export class ConsultationsController {
  constructor(private readonly consultations: ConsultationsService) {}

  @Post('join')
  @Roles('PATIENT')
  join(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(joinConsultationSchema)) dto: JoinConsultationInput,
    @Req() req: Request,
  ) {
    return this.consultations.joinWaiting(actor, dto.appointmentId, requestMeta(req));
  }

  @Get('waiting')
  @Roles('DOCTOR')
  waiting(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(consultationClinicQuerySchema)) query: ConsultationClinicQuery,
    @Req() req: Request,
  ) {
    return this.consultations.waiting(actor, query.clinicId, requestMeta(req));
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'PATIENT')
  get(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.consultations.get(actor, id, requestMeta(req));
  }

  @Post(':id/admit')
  @Roles('DOCTOR')
  admit(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.consultations.admit(actor, id, requestMeta(req));
  }

  @Post(':id/end')
  @Roles('DOCTOR', 'PATIENT')
  end(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.consultations.end(actor, id, requestMeta(req));
  }

  @Post(':id/signal')
  @Roles('DOCTOR', 'PATIENT')
  signal(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(postSignalSchema)) dto: PostSignalInput,
  ) {
    return this.consultations.postSignal(actor, id, dto);
  }

  @Get(':id/signal')
  @Roles('DOCTOR', 'PATIENT')
  listSignals(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(signalQuerySchema)) query: SignalQuery,
  ) {
    return this.consultations.listSignals(actor, id, query.type, query.after ?? 0);
  }

  @Get(':id/messages')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'PATIENT')
  messages(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.consultations.listMessages(actor, id, requestMeta(req));
  }

  @Post(':id/messages')
  @Roles('DOCTOR', 'PATIENT')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  postMessage(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(postConsultationMessageSchema)) dto: PostConsultationMessageInput,
    @Req() req: Request,
  ) {
    return this.consultations.postMessage(actor, id, dto.body, requestMeta(req));
  }

  @Post(':id/files')
  @Roles('DOCTOR', 'PATIENT')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  declareFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(consultationFileSchema)) dto: ConsultationFileInput,
    @Req() req: Request,
  ) {
    return this.consultations.declareFile(actor, id, dto, requestMeta(req));
  }

  @Post(':id/files/:attachmentId/complete')
  @Roles('DOCTOR', 'PATIENT')
  completeFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Req() req: Request,
  ) {
    return this.consultations.completeFile(actor, id, attachmentId, requestMeta(req));
  }
}
