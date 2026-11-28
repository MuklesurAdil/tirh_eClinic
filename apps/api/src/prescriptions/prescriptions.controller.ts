import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createPrescriptionSchema,
  createPrescriptionTemplateSchema,
  favouriteMedicineSchema,
  medicineSearchQuerySchema,
  prescriptionLookupSchema,
  updatePrescriptionSchema,
  updatePrescriptionTemplateSchema,
  type CreatePrescriptionInput,
  type CreatePrescriptionTemplateInput,
  type FavouriteMedicineInput,
  type MedicineSearchQuery,
  type PrescriptionLookupInput,
  type UpdatePrescriptionInput,
  type UpdatePrescriptionTemplateInput,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { MedicinesService } from './medicines.service';
import { PrescriptionsService } from './prescriptions.service';
import { PrescriptionTemplatesService } from './prescription-templates.service';

@ApiTags('medicines')
@ApiBearerAuth()
@Controller('medicines')
export class MedicinesController {
  constructor(private readonly medicines: MedicinesService) {}

  @Get('search')
  @Roles('DOCTOR')
  search(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(medicineSearchQuerySchema)) query: MedicineSearchQuery,
  ) {
    return this.medicines.search(actor, query);
  }

  @Get('favourites')
  @Roles('DOCTOR')
  favourites(@CurrentUser() actor: AuthenticatedUser) {
    return this.medicines.listFavourites(actor);
  }

  @Post('favourites')
  @Roles('DOCTOR')
  addFavourite(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(favouriteMedicineSchema)) dto: FavouriteMedicineInput,
    @Req() req: Request,
  ) {
    return this.medicines.addFavourite(actor, dto, requestMeta(req));
  }

  @Delete('favourites/:id')
  @Roles('DOCTOR')
  removeFavourite(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.medicines.removeFavourite(actor, id, requestMeta(req));
  }

  @Get('recent')
  @Roles('DOCTOR')
  recent(@CurrentUser() actor: AuthenticatedUser) {
    return this.medicines.recent(actor);
  }
}

@ApiTags('prescription-templates')
@ApiBearerAuth()
@Controller('prescription-templates')
export class PrescriptionTemplatesController {
  constructor(private readonly templates: PrescriptionTemplatesService) {}

  @Get()
  @Roles('DOCTOR')
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.templates.list(actor);
  }

  @Post()
  @Roles('DOCTOR')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPrescriptionTemplateSchema)) dto: CreatePrescriptionTemplateInput,
    @Req() req: Request,
  ) {
    return this.templates.create(actor, dto, requestMeta(req));
  }

  @Patch(':id')
  @Roles('DOCTOR')
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePrescriptionTemplateSchema)) dto: UpdatePrescriptionTemplateInput,
    @Req() req: Request,
  ) {
    return this.templates.update(actor, id, dto, requestMeta(req));
  }

  @Delete(':id')
  @Roles('DOCTOR')
  remove(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.templates.remove(actor, id, requestMeta(req));
  }
}

@ApiTags('prescriptions')
@ApiBearerAuth()
@Controller()
export class VisitPrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Get('visits/:visitId/prescriptions')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  forVisit(@CurrentUser() actor: AuthenticatedUser, @Param('visitId') visitId: string, @Req() req: Request) {
    return this.prescriptions.listForVisit(actor, visitId, requestMeta(req));
  }

  @Get('records/:recordId/prescriptions')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  forRecord(@CurrentUser() actor: AuthenticatedUser, @Param('recordId') recordId: string, @Req() req: Request) {
    return this.prescriptions.listForRecord(actor, recordId, requestMeta(req));
  }
}

@ApiTags('prescriptions')
@ApiBearerAuth()
@Controller('prescriptions')
export class PrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Post()
  @Roles('DOCTOR')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPrescriptionSchema)) dto: CreatePrescriptionInput,
    @Req() req: Request,
  ) {
    return this.prescriptions.create(actor, dto, requestMeta(req));
  }

  @HttpCode(200)
  @Post('lookup')
  @Roles('SUPER_ADMIN', 'ADMIN')
  lookup(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(prescriptionLookupSchema)) dto: PrescriptionLookupInput,
    @Req() req: Request,
  ) {
    return this.prescriptions.lookupByMobile(actor, dto, requestMeta(req));
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  get(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.prescriptions.get(actor, id, requestMeta(req));
  }

  @Patch(':id')
  @Roles('DOCTOR')
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePrescriptionSchema)) dto: UpdatePrescriptionInput,
    @Req() req: Request,
  ) {
    return this.prescriptions.update(actor, id, dto, requestMeta(req));
  }

  @Post(':id/issue')
  @Roles('DOCTOR')
  issue(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.prescriptions.issue(actor, id, requestMeta(req));
  }

  @Get(':id/download')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  download(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.prescriptions.download(actor, id, requestMeta(req));
  }

  @Post(':id/sms')
  @Roles('DOCTOR')
  sms(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.prescriptions.sendSms(actor, id, requestMeta(req));
  }
}
