import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { ClinicExportController } from './clinic-export.controller';
import { ClinicExportService } from './clinic-export.service';

@Module({
  imports: [ClinicsModule],
  controllers: [ClinicExportController],
  providers: [ClinicExportService],
})
export class ExportModule {}
