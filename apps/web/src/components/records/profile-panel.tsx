'use client';

import { FormEvent, useState } from 'react';
import { Notice, PrimaryButton } from '@/components/shell';
import { DateField, SelectField, TextField } from '@/components/ui/fields';
import { ApiError, api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { BLOOD_GROUPS, GENDERS, type RecordSummary } from '@/lib/records';
import { cardClass as card } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';


/** The patient edits their own profile and their family members'. Clinic roles see it read-only. */
export function ProfilePanel({ record, canEdit, onSaved }: { record: RecordSummary; canEdit: boolean; onSaved: (record: RecordSummary) => void }) {
  const own = record.kind === 'SELF';
  const [name, setName] = useState(record.name);
  const [dateOfBirth, setDateOfBirth] = useState(record.dateOfBirth ?? '');
  const [gender, setGender] = useState(record.gender ?? '');
  const [bloodGroup, setBloodGroup] = useState(record.bloodGroup ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setFieldErrors({});
    try {
      const updated = await api<RecordSummary>(`/records/${record.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: own ? undefined : name,
          dateOfBirth: dateOfBirth || undefined,
          gender: gender || undefined,
          bloodGroup: bloodGroup || null,
        }),
      });
      onSaved(updated);
      setMessage(t('records.profileSaved'));
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors) setFieldErrors(caught.fieldErrors);
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={card} onSubmit={save}>
      <h2 className="text-lg font-semibold">{t('records.profileTitle')}</h2>
      {own ? <p className="text-sm text-muted">{t('records.profileHint')}</p> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t('common.name')} error={fieldErrors.name?.[0]} value={name} disabled={own || !canEdit} onChange={(event) => setName(event.target.value)} />
        <DateField label={t('records.dob')} error={fieldErrors.dateOfBirth?.[0]} value={dateOfBirth} disabled={!canEdit} onChange={(event) => setDateOfBirth(event.target.value)} />
        <SelectField label={t('records.genderLabel')} value={gender} disabled={!canEdit} onChange={(event) => setGender(event.target.value)}>
          <option value="" />
          {GENDERS.map((item) => <option key={item} value={item}>{t(`records.gender.${item}`)}</option>)}
        </SelectField>
        <SelectField label={t('records.bloodGroup')} value={bloodGroup} disabled={!canEdit} onChange={(event) => setBloodGroup(event.target.value)}>
          <option value="">{t('records.bloodGroupUnknown')}</option>
          {BLOOD_GROUPS.map((item) => <option key={item} value={item}>{item}</option>)}
        </SelectField>
      </div>
      {canEdit ? <PrimaryButton type="submit" disabled={busy}>{t('records.saveProfile')}</PrimaryButton> : null}
    </form>
  );
}
