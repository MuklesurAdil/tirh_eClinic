import { Controller, Get, Header, Param, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ClinicExportService } from './clinic-export.service';

@ApiTags('export')
@ApiBearerAuth()
@Controller('clinics')
export class ClinicExportController {
  constructor(private readonly exports: ClinicExportService) {}

  @Get(':id/export')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  @Header('Content-Disposition', 'attachment; filename="clinic-export.json"')
  exportClinic(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.exports.exportClinic(actor, id, requestMeta(req));
  }
}
