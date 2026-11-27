'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PrimaryButton } from '@/components/shell';
import { SelectField, TextField } from '@/components/ui/fields';
import { ApiError, api, errorText } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import type { ClinicChoice, Vital } from '@/lib/records';

const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';
const READINGS = ['heightCm', 'weightKg', 'temperatureC', 'pulseBpm', 'systolic', 'diastolic', 'spo2', 'respiratoryRate'] as const;
type Reading = (typeof READINGS)[number];

export function VitalsPanel({
  recordId,
  clinics,
  canEdit,
  visitId,
  fixedClinicId,
}: {
  recordId: string;
  clinics: ClinicChoice[];
  canEdit: boolean;
  /** When set, the list shows only this visit's vitals and new readings attach to it. */
  visitId?: string;
  fixedClinicId?: string;
}) {
  const [items, setItems] = useState<Vital[]>([]);
  const [clinicId, setClinicId] = useState(fixedClinicId ?? '');
  const [values, setValues] = useState<Record<Reading, string>>(() => Object.fromEntries(READINGS.map((key) => [key, ''])) as Record<Reading, string>);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const rows = await api<Vital[]>(`/records/${recordId}/vitals`);
      setItems(visitId ? rows.filter((row) => row.visitId === visitId) : rows);
    } catch (caught) {
      setError(errorText(caught));
    }
  }, [recordId, visitId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!fixedClinicId && !clinicId && clinics[0]) setClinicId(clinics[0].id);
  }, [clinics, clinicId, fixedClinicId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setFieldErrors({});
    const body: Record<string, unknown> = { clinicId: fixedClinicId ?? clinicId, visitId };
    for (const key of READINGS) {
      if (values[key].trim() !== '') body[key] = Number(values[key]);
    }
    try {
      await api('/records/' + recordId + '/vitals', { method: 'POST', body: JSON.stringify(body) });
      setValues(Object.fromEntries(READINGS.map((key) => [key, ''])) as Record<Reading, string>);
      setMessage(t('records.vitals.added'));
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
      <h2 className="text-lg font-semibold">{t('records.vitals.title')}</h2>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}

      {canEdit ? (
        <form className={card} onSubmit={submit}>
          <h3 className="font-medium">{t('records.vitals.add')}</h3>
          {!fixedClinicId ? (
            <SelectField label={t('records.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)} required>
              {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
            </SelectField>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {READINGS.map((key) => (
              <TextField
                key={key}
                label={t(`records.vitals.${key}`)}
                error={fieldErrors[key]?.[0]}
                type="number"
                inputMode="decimal"
                step="any"
                value={values[key]}
                onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
              />
            ))}
          </div>
          <PrimaryButton type="submit" disabled={busy || !(fixedClinicId ?? clinicId)}>{t('common.save')}</PrimaryButton>
        </form>
      ) : null}

      {items.length === 0 ? (
        <p className="text-[var(--muted)]">{t('records.vitals.empty')}</p>
      ) : (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {items.map((row) => (
            <li key={row.id} className="space-y-1 px-4 py-3">
              <p className="font-medium">{formatDateTime(row.recordedAt)} · {row.clinicName}</p>
              <p className="text-sm">{summarise(row)}</p>
              <p className="text-sm text-[var(--muted)]">{t('records.vitals.by', { name: row.recordedByName })}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function summarise(row: Vital): string {
  const parts: string[] = [];
  if (row.heightCm != null) parts.push(`${t('records.vitals.heightCm')}: ${row.heightCm}`);
  if (row.weightKg != null) parts.push(`${t('records.vitals.weightKg')}: ${row.weightKg}`);
  if (row.temperatureC != null) parts.push(`${t('records.vitals.temperatureC')}: ${row.temperatureC}`);
  if (row.pulseBpm != null) parts.push(`${t('records.vitals.pulseBpm')}: ${row.pulseBpm}`);
  if (row.systolic != null && row.diastolic != null) parts.push(t('records.vitals.bp', { systolic: row.systolic, diastolic: row.diastolic }));
  if (row.spo2 != null) parts.push(`${t('records.vitals.spo2')}: ${row.spo2}`);
  if (row.respiratoryRate != null) parts.push(`${t('records.vitals.respiratoryRate')}: ${row.respiratoryRate}`);
  return parts.join(' · ');
}
