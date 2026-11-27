import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  createQueueTokenSchema,
  queueQuerySchema,
  type CreateQueueTokenInput,
  type QueueQuery,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { QueueService } from './queue.service';

@ApiTags('queue')
@ApiBearerAuth()
@Controller('queue')
export class QueueController {
  constructor(private readonly queue: QueueService) {}

  @Get('board/:clinicId')
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  board(@Param('clinicId') clinicId: string) {
    return this.queue.board(clinicId);
  }

  @Get('clinics/:clinicId')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  snapshot(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicId') clinicId: string,
    @Query(new ZodValidationPipe(queueQuerySchema)) query: QueueQuery,
    @Req() req: Request,
  ) {
    return this.queue.snapshot(actor, clinicId, query.date, requestMeta(req));
  }

  @Post('clinics/:clinicId/tokens')
  @Roles('DOCTOR', 'STAFF')
  issue(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicId') clinicId: string,
    @Body(new ZodValidationPipe(createQueueTokenSchema)) dto: CreateQueueTokenInput,
    @Req() req: Request,
  ) {
    return this.queue.issueToken(actor, clinicId, dto, requestMeta(req));
  }

  @Post('clinics/:clinicId/call-next')
  @HttpCode(200)
  @Roles('DOCTOR', 'STAFF')
  callNext(@CurrentUser() actor: AuthenticatedUser, @Param('clinicId') clinicId: string, @Req() req: Request) {
    return this.queue.callNext(actor, clinicId, requestMeta(req));
  }

  @Post('tokens/:id/complete')
  @HttpCode(200)
  @Roles('DOCTOR', 'STAFF')
  complete(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.queue.complete(actor, id, requestMeta(req));
  }

  @Post('tokens/:id/skip')
  @HttpCode(200)
  @Roles('DOCTOR', 'STAFF')
  skip(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.queue.skip(actor, id, requestMeta(req));
  }
}
