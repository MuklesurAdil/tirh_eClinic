import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { QueueController } from './queue.controller';
import { QueueService } from './queue.service';

@Module({
  imports: [ClinicsModule],
  controllers: [QueueController],
  providers: [QueueService],
})
export class QueueModule {}
