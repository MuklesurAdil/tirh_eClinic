'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { SlotPicker } from '@/components/slot-picker';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { ConfirmDialog } from '@/components/ui/kit';
import { api, errorText } from '@/lib/api';
import { addDays, dateInIst, formatDateTime, formatRupees, todayInIst } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import type { RecordSummary } from '@/lib/records';
import { useSession } from '@/lib/session';

type ClinicChoice = {
  id: string;
  name: string;
  doctorName?: string;
  address?: string | null;
  consultationFeePaise?: number | null;
  owner?: { name: string };
};
type Appointment = {
  id: string;
  clinicId: string;
  clinicName: string;
  patient: { id: string; name: string; mobile: string | null };
  record?: { id: string; kind: 'SELF' | 'DEPENDENT'; name: string } | null;
  startsAt: string;
  endsAt: string;
  status: 'BOOKED' | 'CANCELLED' | 'NO_SHOW';
  consultationId?: string | null;
};
type FoundPatient = { id: string; name: string; mobile: string; records: RecordSummary[] };

const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';

function personLabel(record: RecordSummary): string {
  return record.kind === 'SELF'
    ? t('appointments.forSelf', { name: record.name })
    : t('appointments.forPerson', { name: record.name, relationship: record.relationship ? t(`records.relationship.${record.relationship}`) : '' });
}

/** Same-day BOOKED stays active even after the slot clock time (doctor may be delayed). */
function isActionable(appointment: Appointment): boolean {
  return appointment.status === 'BOOKED' && dateInIst(appointment.startsAt) >= todayInIst();
}

export default function AppointmentsPage() {
  const { user } = useSession();
  const [clinics, setClinics] = useState<ClinicChoice[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [mobile, setMobile] = useState('');
  const [patient, setPatient] = useState<FoundPatient | null>(null);
  const [myRecords, setMyRecords] = useState<RecordSummary[]>([]);
  // Who the booking is for. A patient can book for family; staff pick among the found patient's records.
  const [recordId, setRecordId] = useState('');
  const [movingId, setMovingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [pendingCancel, setPendingCancel] = useState<Appointment | null>(null);

  const role = user?.role;
  const isPatient = role === 'PATIENT';
  const canBook = role === 'PATIENT' || role === 'STAFF' || role === 'DOCTOR';
  const isViewOnly = role === 'ADMIN' || role === 'SUPER_ADMIN';

  useEffect(() => {
    if (!user) return;
    const source = user.role === 'PATIENT' ? '/clinics/bookable' : '/clinics';
    api<ClinicChoice[]>(source)
      .then((list) => {
        setClinics(list);
        setClinicId((current) => current || (isViewOnly ? '' : list[0]?.id ?? ''));
      })
      .catch((caught) => setError(errorText(caught)));
  }, [isViewOnly, user]);

  useEffect(() => {
    if (user?.role !== 'PATIENT') return;
    api<RecordSummary[]>('/records')
      .then((list) => {
        setMyRecords(list);
        setRecordId((current) => current || list[0]?.id || '');
      })
      .catch((caught) => setError(errorText(caught)));
  }, [user?.role]);

  const load = useCallback(async () => {
    if (!user) return;
    const to = addDays(todayInIst(), 30);
    const from = addDays(todayInIst(), -7);
    const query = new URLSearchParams({ from, to });
    // A patient sees their appointments at every clinic. Everyone else sees the chosen clinic.
    if (clinicId && user.role !== 'PATIENT') query.set('clinicId', clinicId);
    try {
      setAppointments(await api<Appointment[]>(`/appointments?${query.toString()}`));
    } catch (caught) {
      setError(errorText(caught));
    }
  }, [clinicId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const { upcoming, recent } = useMemo(() => {
    const today = todayInIst();
    const next: Appointment[] = [];
    const past: Appointment[] = [];
    for (const appointment of appointments) {
      if (appointment.status === 'BOOKED' && dateInIst(appointment.startsAt) >= today) {
        next.push(appointment);
      } else if (appointment.status === 'NO_SHOW' || appointment.status === 'CANCELLED' || appointment.status === 'BOOKED') {
        past.push(appointment);
      }
    }
    past.sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime());
    return { upcoming: next, recent: past };
  }, [appointments]);

  if (!user) return null;

  const selected = clinics.find((clinic) => clinic.id === clinicId);

  async function act(work: () => Promise<void>, done: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
      setMessage(done);
      await load();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setVersion((current) => current + 1);
      setBusy(false);
    }
  }

  async function findPatient() {
    setError('');
    setPatient(null);
    setRecordId('');
    try {
      const found = await api<FoundPatient>(`/patients/lookup?mobile=${encodeURIComponent(mobile)}`);
      setPatient(found);
      setRecordId(found.records[0]?.id ?? '');
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  function book(startsAt: string) {
    if (!isPatient && !patient) {
      setError(t('appointments.choosePatient'));
      return;
    }
    return act(async () => {
      await api('/appointments', {
        method: 'POST',
        body: JSON.stringify({ clinicId, startsAt, patientId: isPatient ? undefined : patient?.id, recordId: recordId || undefined }),
      });
    }, t('appointments.booked'));
  }

  function move(appointmentId: string, startsAt: string) {
    return act(async () => {
      await api(`/appointments/${appointmentId}/reschedule`, { method: 'PATCH', body: JSON.stringify({ startsAt }) });
      setMovingId(null);
    }, t('appointments.rescheduled'));
  }

  function cancel(appointmentId: string) {
    return act(async () => {
      await api(`/appointments/${appointmentId}/cancel`, { method: 'POST' });
    }, t('appointments.cancelled'));
  }

  async function joinConsult(appointmentId: string) {
    setBusy(true);
    setError('');
    try {
      const consult = await api<{ id: string }>('/consultations/join', {
        method: 'POST',
        body: JSON.stringify({ appointmentId }),
      });
      window.location.href = `/consult/${consult.id}`;
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  function renderRow(appointment: Appointment, allowActions: boolean) {
    return (
      <li key={appointment.id} className="space-y-3 px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-medium">{formatDateTime(appointment.startsAt)}</p>
            <p className="text-sm text-[var(--muted)]">
              {appointment.clinicName}
              {isPatient && appointment.record?.kind !== 'DEPENDENT' ? '' : ` · ${appointment.record?.name ?? appointment.patient.name}`}
              {' · '}
              {t(`appointments.status.${appointment.status}`)}
            </p>
          </div>
          {allowActions && canBook && isActionable(appointment) ? (
            <div className="flex flex-wrap gap-2">
              {isPatient ? (
                <Button type="button" variant="secondary" disabled={busy} onClick={() => joinConsult(appointment.id)}>
                  {t('consult.fromAppointments')}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                onClick={() => setMovingId(movingId === appointment.id ? null : appointment.id)}
              >
                {movingId === appointment.id ? t('appointments.closePicker') : t('appointments.reschedule')}
              </Button>
              <Button type="button" variant="danger" disabled={busy} onClick={() => setPendingCancel(appointment)}>
                {t('appointments.cancel')}
              </Button>
            </div>
          ) : null}
        </div>
        {movingId === appointment.id ? (
          <SlotPicker
            clinicId={appointment.clinicId}
            onPick={(startsAt) => move(appointment.id, startsAt)}
            busy={busy}
            refreshKey={version}
          />
        ) : null}
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('appointments.title')} intro={t('appointments.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      {isViewOnly ? <Notice>{t('appointments.readOnlyNote')}</Notice> : null}

      {clinics.length === 0 ? (
        <p className="text-[var(--muted)]">{t('appointments.noClinics')}</p>
      ) : (
        <section className={card}>
          <h2 className="text-lg font-semibold">{canBook ? t('appointments.bookTitle') : t('appointments.upcoming')}</h2>
          <SelectField
            label={t('appointments.clinic')}
            value={clinicId}
            onChange={(event) => {
              setClinicId(event.target.value);
              setMovingId(null);
            }}
          >
            {isViewOnly ? <option value="">{t('appointments.filterAll')}</option> : null}
            {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
          </SelectField>
          {selected && canBook ? (
            <div className="text-sm text-[var(--muted)]">
              <p>{t('appointments.doctor')}: {selected.doctorName ?? selected.owner?.name}</p>
              {selected.address ? <p>{selected.address}</p> : null}
              {selected.consultationFeePaise != null ? (
                <p>{t('appointments.fee', { amount: formatRupees(selected.consultationFeePaise) })}</p>
              ) : null}
            </div>
          ) : null}

          {canBook && !isPatient ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-48 flex-1">
                  <TextField label={t('appointments.patientMobile')} inputMode="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} />
                </div>
                <PrimaryButton onClick={findPatient} disabled={mobile.trim().length < 8}>{t('appointments.findPatient')}</PrimaryButton>
              </div>
              {patient ? <Notice>{t('appointments.patientFound', { name: patient.name })}</Notice> : <p className="text-sm text-[var(--muted)]">{t('appointments.choosePatient')}</p>}
              {patient && patient.records.length > 1 ? (
                <SelectField label={t('appointments.forRecord')} value={recordId} onChange={(event) => setRecordId(event.target.value)}>
                  {patient.records.map((record) => (
                    <option key={record.id} value={record.id}>{personLabel(record)}</option>
                  ))}
                </SelectField>
              ) : null}
            </div>
          ) : null}

          {isPatient && myRecords.length > 1 ? (
            <SelectField label={t('appointments.bookingFor')} value={recordId} onChange={(event) => setRecordId(event.target.value)}>
              {myRecords.map((record) => (
                <option key={record.id} value={record.id}>{personLabel(record)}</option>
              ))}
            </SelectField>
          ) : null}

          {canBook && clinicId ? (
            <SlotPicker clinicId={clinicId} onPick={book} busy={busy} refreshKey={version} />
          ) : null}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('appointments.upcoming')}</h2>
        {upcoming.length === 0 ? (
          <p className="text-[var(--muted)]">{t('appointments.empty')}</p>
        ) : (
          <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
            {upcoming.map((appointment) => renderRow(appointment, true))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('appointments.recent')}</h2>
        {recent.length === 0 ? (
          <p className="text-[var(--muted)]">{t('appointments.emptyRecent')}</p>
        ) : (
          <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
            {recent.map((appointment) => renderRow(appointment, false))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={pendingCancel !== null}
        title={t('appointments.cancel')}
        body={pendingCancel ? formatDateTime(pendingCancel.startsAt) : ''}
        confirmLabel={t('appointments.cancel')}
        onClose={() => setPendingCancel(null)}
        onConfirm={() => {
          const appointmentId = pendingCancel?.id;
          setPendingCancel(null);
          if (appointmentId) void cancel(appointmentId);
        }}
      />
    </div>
  );
}
