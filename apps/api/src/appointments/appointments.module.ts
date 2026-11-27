import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { RecordsModule } from '../records/records.module';
import { SmsModule } from '../sms/sms.module';
import { AppointmentNotifier } from './appointment-notifier';
import { AppointmentsController, PatientsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';
import { ReminderService } from './reminder.service';

@Module({
  imports: [ClinicsModule, RecordsModule, SmsModule],
  controllers: [AppointmentsController, PatientsController],
  providers: [AppointmentsService, AppointmentNotifier, ReminderService],
  exports: [AppointmentsService, ReminderService],
})
export class AppointmentsModule {}
