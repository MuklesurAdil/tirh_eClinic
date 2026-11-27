import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { StorageModule } from '../storage/storage.module';
import { AttachmentsService } from './attachments.service';
import { CaseFormsController } from './case-forms.controller';
import { CaseFormsService } from './case-forms.service';
import { ClinicalService } from './clinical.service';
import { RecordAccessService } from './record-access.service';
import { ImportedPatientsController, PatientImportController } from './patient-import.controller';
import { PatientImportService } from './patient-import.service';
import { AttachmentsController, RecordsController, VisitsController } from './records.controller';
import { RecordsService } from './records.service';
import { TimelineService } from './timeline.service';

@Module({
  imports: [ClinicsModule, StorageModule],
  controllers: [RecordsController, VisitsController, AttachmentsController, CaseFormsController, PatientImportController, ImportedPatientsController],
  providers: [
    RecordAccessService,
    RecordsService,
    PatientImportService,
    ClinicalService,
    AttachmentsService,
    CaseFormsService,
    TimelineService,
  ],
  exports: [RecordsService, RecordAccessService, ClinicalService],
})
export class RecordsModule {}
