import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { MedicinesModule } from '../medicines/medicines.module';
import { RecordsModule } from '../records/records.module';
import { SmsModule } from '../sms/sms.module';
import { StorageModule } from '../storage/storage.module';
import {
  PrescriptionsController,
  PrescriptionTemplatesController,
  VisitPrescriptionsController,
} from './prescriptions.controller';
import { PrescriptionsService } from './prescriptions.service';
import { PrescriptionTemplatesService } from './prescription-templates.service';

@Module({
  imports: [RecordsModule, StorageModule, SmsModule, ClinicsModule, MedicinesModule],
  controllers: [PrescriptionsController, VisitPrescriptionsController, PrescriptionTemplatesController],
  providers: [PrescriptionsService, PrescriptionTemplatesService],
  exports: [PrescriptionsService, PrescriptionTemplatesService],
})
export class PrescriptionsModule {}
