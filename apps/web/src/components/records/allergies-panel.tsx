'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { ApiError, api, errorText } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { ALLERGY_SEVERITIES, type Allergy, type ClinicChoice } from '@/lib/records';

const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';

export function AllergiesPanel({ recordId, clinics, canEdit }: { recordId: string; clinics: ClinicChoice[]; canEdit: boolean }) {
  const [items, setItems] = useState<Allergy[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [substance, setSubstance] = useState('');
  const [reaction, setReaction] = useState('');
  const [severity, setSeverity] = useState<(typeof ALLERGY_SEVERITIES)[number]>('MILD');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setItems(await api<Allergy[]>(`/records/${recordId}/allergies`));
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

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setFieldErrors({});
    try {
      await api(`/records/${recordId}/allergies`, {
        method: 'POST',
        body: JSON.stringify({ clinicId, substance, reaction: reaction || undefined, severity }),
      });
      setSubstance('');
      setReaction('');
      setSeverity('MILD');
      setMessage(t('records.allergy.added'));
      await load();
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors) setFieldErrors(caught.fieldErrors);
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  async function resolve(allergyId: string) {
    setError('');
    setMessage('');
    try {
      await api(`/records/${recordId}/allergies/${allergyId}/resolve`, { method: 'POST' });
      setMessage(t('records.allergy.resolved'));
      await load();
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{t('records.allergy.title')}</h2>
      <p className="text-sm text-[var(--muted)]">{t('records.allergy.clinicNote')}</p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}

      {canEdit ? (
        <form className={card} onSubmit={add}>
          <h3 className="font-medium">{t('records.allergy.add')}</h3>
          <SelectField label={t('records.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)} required>
            {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
          </SelectField>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t('records.allergy.substance')} error={fieldErrors.substance?.[0]} value={substance} onChange={(event) => setSubstance(event.target.value)} required minLength={2} maxLength={120} />
            <SelectField label={t('records.allergy.severity')} value={severity} onChange={(event) => setSeverity(event.target.value as typeof severity)}>
              {ALLERGY_SEVERITIES.map((item) => <option key={item} value={item}>{t(`records.allergy.severities.${item}`)}</option>)}
            </SelectField>
          </div>
          <TextField label={t('records.allergy.reaction')} error={fieldErrors.reaction?.[0]} value={reaction} onChange={(event) => setReaction(event.target.value)} maxLength={300} />
          <PrimaryButton type="submit" disabled={busy || !clinicId}>{t('common.save')}</PrimaryButton>
        </form>
      ) : null}

      {items.length === 0 ? (
        <p className="text-[var(--muted)]">{t('records.allergy.empty')}</p>
      ) : (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {items.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div>
                <p className={`font-medium ${row.resolvedAt ? 'text-[var(--muted)] line-through' : ''}`}>
                  {row.substance} · {t(`records.allergy.severities.${row.severity}`)}
                </p>
                {row.reaction ? <p className="text-sm">{row.reaction}</p> : null}
                <p className="text-sm text-[var(--muted)]">
                  {row.clinicName} · {row.recordedByName} · {formatDateTime(row.createdAt)}
                  {row.resolvedAt ? ` · ${t('records.allergy.resolvedOn', { date: formatDateTime(row.resolvedAt) })}` : ''}
                </p>
              </div>
              {canEdit && !row.resolvedAt ? (
                <Button type="button" variant="outline" onClick={() => resolve(row.id)}>
                  {t('records.allergy.resolve')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
