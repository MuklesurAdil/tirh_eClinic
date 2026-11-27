import { Controller, Get, HttpCode, Param, Post, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { MAX_PATIENT_IMPORT_BYTES } from '@eclinic/shared';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { PatientImportService } from './patient-import.service';

type Upload = { buffer: Buffer; size: number; originalname: string; mimetype: string };

@ApiTags('records')
@ApiBearerAuth()
@Controller('clinics/:clinicId/patient-imports')
export class PatientImportController {
  constructor(private readonly imports: PatientImportService) {}

  @Get('template')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  async template(@Res() res: Response) {
    const body = await this.imports.template();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="patient-import.xlsx"');
    res.send(body);
  }

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  list(@CurrentUser() actor: AuthenticatedUser, @Param('clinicId') clinicId: string, @Req() req: Request) {
    return this.imports.list(actor, clinicId, requestMeta(req));
  }

  @Get(':importId')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  report(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicId') clinicId: string,
    @Param('importId') importId: string,
    @Req() req: Request,
  ) {
    return this.imports.report(actor, clinicId, importId, requestMeta(req));
  }

  @Post()
  @HttpCode(200)
  @Roles('DOCTOR', 'STAFF')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PATIENT_IMPORT_BYTES } }))
  upload(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('clinicId') clinicId: string,
    @UploadedFile() file: Upload | undefined,
    @Req() req: Request,
  ) {
    return this.imports.importFile(actor, clinicId, file, requestMeta(req));
  }
}

@ApiTags('records')
@ApiBearerAuth()
@Controller('clinics/:clinicId/imported-patients')
export class ImportedPatientsController {
  constructor(private readonly imports: PatientImportService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  list(@CurrentUser() actor: AuthenticatedUser, @Param('clinicId') clinicId: string, @Req() req: Request) {
    return this.imports.directory(actor, clinicId, requestMeta(req));
  }
}
