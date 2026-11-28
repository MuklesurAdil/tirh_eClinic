import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { MedicineCatalogService } from './medicine-catalog.service';
import { MedicinesController } from './medicines.controller';
import { MedicinesService } from './medicines.service';

@Module({
  imports: [ClinicsModule],
  controllers: [MedicinesController],
  providers: [MedicinesService, MedicineCatalogService],
  exports: [MedicinesService, MedicineCatalogService],
})
export class MedicinesModule {}
