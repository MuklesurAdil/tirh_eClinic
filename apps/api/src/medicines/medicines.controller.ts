import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  favouriteMedicineSchema,
  listMedicinesQuerySchema,
  medicineSearchQuerySchema,
  pushMedicinesSchema,
  updateMedicineSchema,
  upsertMedicineSchema,
  type FavouriteMedicineInput,
  type ListMedicinesQuery,
  type MedicineSearchQuery,
  type PushMedicinesInput,
  type UpdateMedicineInput,
  type UpsertMedicineInput,
} from '@eclinic/shared';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { MedicineCatalogService } from './medicine-catalog.service';
import { MedicinesService } from './medicines.service';

type Upload = { buffer: Buffer; size: number; originalname: string; mimetype: string };

@ApiTags('medicines')
@ApiBearerAuth()
@Controller('medicines')
export class MedicinesController {
  constructor(
    private readonly medicines: MedicinesService,
    private readonly catalog: MedicineCatalogService,
  ) {}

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

  @Get('import/template')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  async template(@Res() res: Response) {
    const buffer = await this.catalog.template();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="medicine-import-template.xlsx"');
    res.send(buffer);
  }

  @Get('types/:clinicTypeId')
  @Roles('SUPER_ADMIN')
  listType(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicTypeId') clinicTypeId: string,
    @Query(new ZodValidationPipe(listMedicinesQuerySchema)) query: ListMedicinesQuery,
  ) {
    return this.catalog.listTypeMedicines(actor, clinicTypeId, query);
  }

  @Post('types/:clinicTypeId')
  @Roles('SUPER_ADMIN')
  createType(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicTypeId') clinicTypeId: string,
    @Body(new ZodValidationPipe(upsertMedicineSchema)) dto: UpsertMedicineInput,
    @Req() req: Request,
  ) {
    return this.catalog.createTypeMedicine(actor, clinicTypeId, dto, requestMeta(req));
  }

  @Post('types/:clinicTypeId/push')
  @Roles('SUPER_ADMIN')
  pushType(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicTypeId') clinicTypeId: string,
    @Body(new ZodValidationPipe(pushMedicinesSchema)) dto: PushMedicinesInput,
    @Req() req: Request,
  ) {
    return this.catalog.pushTypeMedicines(actor, clinicTypeId, requestMeta(req), dto.clinicId);
  }

  @Post('types/:clinicTypeId/import')
  @Roles('SUPER_ADMIN')
  @UseInterceptors(FileInterceptor('file'))
  importType(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicTypeId') clinicTypeId: string,
    @UploadedFile() file: Upload | undefined,
    @Req() req: Request,
  ) {
    return this.catalog.importTypeMedicines(actor, clinicTypeId, file, requestMeta(req));
  }

  @Patch('types/items/:id')
  @Roles('SUPER_ADMIN')
  updateType(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateMedicineSchema)) dto: UpdateMedicineInput,
    @Req() req: Request,
  ) {
    return this.catalog.updateTypeMedicine(actor, id, dto, requestMeta(req));
  }

  @Delete('types/items/:id')
  @HttpCode(204)
  @Roles('SUPER_ADMIN')
  async deleteType(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    await this.catalog.deleteTypeMedicine(actor, id, requestMeta(req));
  }

  @Get('clinics/:clinicId')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  listClinic(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicId') clinicId: string,
    @Query(new ZodValidationPipe(listMedicinesQuerySchema)) query: ListMedicinesQuery,
  ) {
    return this.catalog.listClinicMedicines(actor, clinicId, query);
  }

  @Post('clinics/:clinicId')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  createClinic(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicId') clinicId: string,
    @Body(new ZodValidationPipe(upsertMedicineSchema)) dto: UpsertMedicineInput,
    @Req() req: Request,
  ) {
    return this.catalog.createClinicMedicine(actor, clinicId, dto, requestMeta(req));
  }

  @Post('clinics/:clinicId/import')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  @UseInterceptors(FileInterceptor('file'))
  importClinic(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicId') clinicId: string,
    @UploadedFile() file: Upload | undefined,
    @Req() req: Request,
  ) {
    return this.catalog.importClinicMedicines(actor, clinicId, file, requestMeta(req));
  }

  @Patch('clinics/items/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  updateClinic(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateMedicineSchema)) dto: UpdateMedicineInput,
    @Req() req: Request,
  ) {
    return this.catalog.updateClinicMedicine(actor, id, dto, requestMeta(req));
  }

  @Delete('clinics/items/:id')
  @HttpCode(204)
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  async deleteClinic(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    await this.catalog.deleteClinicMedicine(actor, id, requestMeta(req));
  }
}
