import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { RecordsModule } from '../records/records.module';
import { SmsModule } from '../sms/sms.module';
import { StorageModule } from '../storage/storage.module';
import { MedicinesController, PrescriptionsController, VisitPrescriptionsController } from './prescriptions.controller';
import { MedicinesService } from './medicines.service';
import { PrescriptionsService } from './prescriptions.service';

@Module({
  imports: [RecordsModule, StorageModule, SmsModule, ClinicsModule],
  controllers: [PrescriptionsController, VisitPrescriptionsController, MedicinesController],
  providers: [PrescriptionsService, MedicinesService],
  exports: [PrescriptionsService],
})
export class PrescriptionsModule {}
