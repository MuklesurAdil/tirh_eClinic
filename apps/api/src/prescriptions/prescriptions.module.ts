import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { RecordsModule } from '../records/records.module';
import { SmsModule } from '../sms/sms.module';
import { StorageModule } from '../storage/storage.module';
import {
  MedicinesController,
  PrescriptionsController,
  PrescriptionTemplatesController,
  VisitPrescriptionsController,
} from './prescriptions.controller';
import { MedicinesService } from './medicines.service';
import { PrescriptionsService } from './prescriptions.service';
import { PrescriptionTemplatesService } from './prescription-templates.service';

@Module({
  imports: [RecordsModule, StorageModule, SmsModule, ClinicsModule],
  controllers: [
    PrescriptionsController,
    VisitPrescriptionsController,
    MedicinesController,
    PrescriptionTemplatesController,
  ],
  providers: [PrescriptionsService, MedicinesService, PrescriptionTemplatesService],
  exports: [PrescriptionsService, PrescriptionTemplatesService],
})
export class PrescriptionsModule {}
