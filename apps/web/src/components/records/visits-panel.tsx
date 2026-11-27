'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PrimaryButton } from '@/components/shell';
import { SelectField, TextArea, TextField } from '@/components/ui/fields';
import { ApiError, api, errorText } from '@/lib/api';
import { addDays, formatDateTime, todayInIst } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import type { ClinicChoice, Visit } from '@/lib/records';

const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';

type BookedAppointment = { id: string; startsAt: string; status: string; record?: { id: string } };

export function VisitsPanel({
  recordId,
  clinics,
  canWrite,
  canOpen,
}: {
  recordId: string;
  clinics: ClinicChoice[];
  /** Doctors start visits. */
  canWrite: boolean;
  /** Clinic roles can open a visit. Patients only see that it happened. */
  canOpen: boolean;
}) {
  const [items, setItems] = useState<Visit[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [appointments, setAppointments] = useState<BookedAppointment[]>([]);
  const [appointmentId, setAppointmentId] = useState('');
  const [complaint, setComplaint] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setItems(await api<Visit[]>(`/records/${recordId}/visits`));
    } catch (caught) {
      setError(errorText(caught));
    }
  }, [recordId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!clinicId && clinics[0]) setClinicId(clinics[0].id);
  }, [clinics, clinicId]);

  // Booked appointments for this person at the chosen clinic that have no visit yet.
  useEffect(() => {
    if (!canWrite || !clinicId) return;
    const from = addDays(todayInIst(), -7);
    const query = new URLSearchParams({ from, to: addDays(from, 37), clinicId });
    api<BookedAppointment[]>(`/appointments?${query.toString()}`)
      .then((rows) => setAppointments(rows.filter((row) => row.status === 'BOOKED' && row.record?.id === recordId)))
      .catch(() => setAppointments([]));
    setAppointmentId('');
  }, [canWrite, clinicId, recordId, items.length]);

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setFieldErrors({});
    try {
      await api(`/records/${recordId}/visits`, {
        method: 'POST',
        body: JSON.stringify({ clinicId, appointmentId: appointmentId || undefined, chiefComplaint: complaint, notes: notes || undefined }),
      });
      setComplaint('');
      setNotes('');
      setMessage(t('records.visit.created'));
      await load();
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors) setFieldErrors(caught.fieldErrors);
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{t('records.visit.title')}</h2>
      {!canOpen ? <p className="text-sm text-[var(--muted)]">{t('records.visit.patientNote')}</p> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}

      {canWrite ? (
        <form className={card} onSubmit={start}>
          <h3 className="font-medium">{t('records.visit.new')}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label={t('records.visit.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)} required>
              {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
            </SelectField>
            <SelectField label={t('records.visit.appointment')} value={appointmentId} onChange={(event) => setAppointmentId(event.target.value)}>
              <option value="">{t('records.visit.noAppointment')}</option>
              {appointments.map((row) => <option key={row.id} value={row.id}>{formatDateTime(row.startsAt)}</option>)}
            </SelectField>
          </div>
          <TextField label={t('records.chiefComplaint')} error={fieldErrors.chiefComplaint?.[0]} value={complaint} onChange={(event) => setComplaint(event.target.value)} required maxLength={500} />
          <TextArea label={t('records.notes')} error={fieldErrors.notes?.[0]} rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={20000} />
          <PrimaryButton type="submit" disabled={busy || !clinicId}>{t('records.visit.create')}</PrimaryButton>
        </form>
      ) : null}

      {items.length === 0 ? (
        <p className="text-[var(--muted)]">{t('records.visit.empty')}</p>
      ) : (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {items.map((visit) => (
            <li key={visit.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{formatDateTime(visit.visitedAt)} · {visit.clinicName}</p>
                <p className="text-sm text-[var(--muted)]">{t('records.visit.with', { doctor: visit.doctorName })}</p>
                {visit.chiefComplaint ? <p className="mt-1 text-sm">{visit.chiefComplaint}</p> : null}
              </div>
              {canOpen ? (
                <Link href={`/visits/${visit.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-[var(--brand)] px-3 text-sm font-medium text-[var(--brand-dark)]">
                  {t('records.visit.open')}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
