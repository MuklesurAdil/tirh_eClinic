import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLINIC_TIME_ZONE } from '@eclinic/shared';
import { ClinicPolicyService } from '../clinics/clinic-policy.service';
import type { SmsProvider } from '../sms/sms-provider';
import { SMS_PROVIDER } from '../sms/sms-provider';

export type NotifiableAppointment = {
  startsAt: Date;
  clinic: { id: string; name: string };
  patient: { mobile: string | null };
};

const formatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: CLINIC_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatForSms(instant: Date): string {
  return `${formatter.format(instant)} IST`;
}

/**
 * Sends appointment SMS through the SmsProvider interface. A failed send is
 * logged without its content and never fails the booking that triggered it.
 */
@Injectable()
export class AppointmentNotifier {
  private readonly logger = new Logger(AppointmentNotifier.name);

  constructor(
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    private readonly policy: ClinicPolicyService,
  ) {}

  booked(appointment: NotifiableAppointment) {
    return this.send(
      appointment,
      `Your appointment at ${appointment.clinic.name} is confirmed for ${formatForSms(appointment.startsAt)}.`,
    );
  }

  rescheduled(appointment: NotifiableAppointment) {
    return this.send(
      appointment,
      `Your appointment at ${appointment.clinic.name} has moved to ${formatForSms(appointment.startsAt)}.`,
    );
  }

  cancelled(appointment: NotifiableAppointment) {
    return this.send(
      appointment,
      `Your appointment at ${appointment.clinic.name} on ${formatForSms(appointment.startsAt)} has been cancelled.`,
    );
  }

  /** Returns true when the provider accepted the message. */
  reminder(appointment: NotifiableAppointment) {
    return this.send(
      appointment,
      `Reminder: your appointment at ${appointment.clinic.name} is on ${formatForSms(appointment.startsAt)}.`,
    );
  }

  private async send(appointment: NotifiableAppointment, message: string): Promise<boolean> {
    const to = appointment.patient.mobile;
    if (!to) return false;
    try {
      if (!(await this.policy.tryConsumeSms(appointment.clinic.id))) return false;
      await this.sms.send({ to, message });
      return true;
    } catch {
      this.logger.error('Appointment SMS failed');
      return false;
    }
  }
}
