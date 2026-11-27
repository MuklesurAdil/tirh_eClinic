import { Body, Controller, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  STARTER_CASE_FORM,
  STARTER_CASE_FORM_NAME,
  caseFormTemplatesQuerySchema,
  caseFormVersionQuerySchema,
  createCaseFormTemplateSchema,
  updateCaseFormTemplateSchema,
  type CaseFormTemplatesQuery,
  type CaseFormVersionQuery,
  type CreateCaseFormTemplateInput,
  type UpdateCaseFormTemplateInput,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CaseFormsService } from './case-forms.service';

@ApiTags('case-forms')
@ApiBearerAuth()
@Controller('case-forms')
export class CaseFormsController {
  constructor(private readonly caseForms: CaseFormsService) {}

  /** The built-in homoeopathy form a doctor can start from. */
  @Get('starter')
  @Roles('DOCTOR')
  starter() {
    return { name: STARTER_CASE_FORM_NAME, schema: STARTER_CASE_FORM };
  }

  @Get('templates')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(caseFormTemplatesQuerySchema)) query: CaseFormTemplatesQuery,
  ) {
    return this.caseForms.listTemplates(actor, query);
  }

  /** A DOCTOR reads this to fill a form. An ADMIN may read it, read-only. */
  @Get('templates/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  get(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(caseFormVersionQuerySchema)) query: CaseFormVersionQuery,
  ) {
    return this.caseForms.getTemplate(actor, id, query.version);
  }

  @Post('templates')
  @Roles('DOCTOR')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCaseFormTemplateSchema)) dto: CreateCaseFormTemplateInput,
    @Req() req: Request,
  ) {
    return this.caseForms.createTemplate(actor, dto, requestMeta(req));
  }

  @Put('templates/:id')
  @Roles('DOCTOR')
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCaseFormTemplateSchema)) dto: UpdateCaseFormTemplateInput,
    @Req() req: Request,
  ) {
    return this.caseForms.updateTemplate(actor, id, dto, requestMeta(req));
  }
}
