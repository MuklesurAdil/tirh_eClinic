import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createClinicTypeSchema,
  updateClinicTypeSchema,
  type CreateClinicTypeInput,
  type UpdateClinicTypeInput,
} from '@eclinic/shared';
import type { Request } from 'express';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicTypesService } from './clinic-types.service';

@ApiTags('clinic-types')
@ApiBearerAuth()
@Controller('clinic-types')
export class ClinicTypesController {
  constructor(private readonly types: ClinicTypesService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.types.list(actor);
  }

  @Post()
  @Roles('SUPER_ADMIN')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createClinicTypeSchema)) dto: CreateClinicTypeInput,
    @Req() req: Request,
  ) {
    return this.types.create(actor, dto, requestMeta(req));
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN')
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateClinicTypeSchema)) dto: UpdateClinicTypeInput,
    @Req() req: Request,
  ) {
    return this.types.update(actor, id, dto, requestMeta(req));
  }
}
