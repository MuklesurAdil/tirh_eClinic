import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { StorageModule } from '../storage/storage.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';

@Module({
  imports: [ClinicsModule, StorageModule],
  controllers: [BillingController],
  providers: [BillingService],
})
export class BillingModule {}
