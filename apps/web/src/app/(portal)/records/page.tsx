'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { PatientImport } from '@/components/patient-import';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { SelectField, TextField } from '@/components/ui/fields';
import { ApiError, api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { BLOOD_GROUPS, GENDERS, RELATIONSHIPS, canOpenRecords, type RecordSummary } from '@/lib/records';
import { useSession } from '@/lib/session';

const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';

type Found = { id: string; name: string; mobile: string; records: RecordSummary[] };

export default function RecordsPage() {
  const { user } = useSession();
  if (!user) return null;
  if (!canOpenRecords(user)) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('records.title')} />
        <Notice tone="danger">{t('errors.RECORDS_NOT_DELEGATED')}</Notice>
      </div>
    );
  }
  return user.role === 'PATIENT' ? <MyRecords /> : <Lookup />;
}

function RecordList({ records }: { records: RecordSummary[] }) {
  return (
    <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
      {records.map((record) => (
        <li key={record.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="font-medium">{record.name}</p>
            <p className="text-sm text-[var(--muted)]">
              {record.kind === 'DEPENDENT' && record.relationship ? t(`records.relationship.${record.relationship}`) : t('records.self')}
              {record.ageYears != null ? ` · ${t('records.age', { years: record.ageYears })}` : ''}
              {record.gender ? ` · ${t(`records.gender.${record.gender}`)}` : ''}
            </p>
          </div>
          <Link href={`/records/${record.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-[var(--brand)] px-4 text-sm font-medium text-white">
            {t('records.open')}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function MyRecords() {
  const [records, setRecords] = useState<RecordSummary[]>([]);
  const [name, setName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<string>('FEMALE');
  const [relationship, setRelationship] = useState<string>('CHILD');
  const [bloodGroup, setBloodGroup] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setRecords(await api<RecordSummary[]>('/records'));
    } catch (caught) {
      setError(errorText(caught));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setFieldErrors({});
    try {
      await api('/records/dependents', {
        method: 'POST',
        body: JSON.stringify({ name, dateOfBirth, gender, relationship, bloodGroup: bloodGroup || undefined }),
      });
      setName('');
      setDateOfBirth('');
      setBloodGroup('');
      setMessage(t('records.dependentAdded'));
      await load();
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors) setFieldErrors(caught.fieldErrors);
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('records.myTitle')} intro={t('records.myIntro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      <RecordList records={records} />

      <form className={card} onSubmit={add}>
        <h2 className="text-lg font-semibold">{t('records.addDependent')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t('records.dependentName')} error={fieldErrors.name?.[0]} value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={120} />
          <SelectField label={t('records.dependentRelationship')} value={relationship} onChange={(event) => setRelationship(event.target.value)}>
            {RELATIONSHIPS.map((item) => <option key={item} value={item}>{t(`records.relationship.${item}`)}</option>)}
          </SelectField>
          <TextField label={t('records.dob')} type="date" error={fieldErrors.dateOfBirth?.[0]} value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} required />
          <SelectField label={t('records.genderLabel')} value={gender} onChange={(event) => setGender(event.target.value)}>
            {GENDERS.map((item) => <option key={item} value={item}>{t(`records.gender.${item}`)}</option>)}
          </SelectField>
          <SelectField label={`${t('records.bloodGroup')} (${t('common.optional')})`} value={bloodGroup} onChange={(event) => setBloodGroup(event.target.value)}>
            <option value="">{t('records.bloodGroupUnknown')}</option>
            {BLOOD_GROUPS.map((item) => <option key={item} value={item}>{item}</option>)}
          </SelectField>
        </div>
        <PrimaryButton type="submit" disabled={busy}>{t('records.addDependent')}</PrimaryButton>
      </form>
    </div>
  );
}

function Lookup() {
  const { user } = useSession();
  const [mobile, setMobile] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState('');

  async function find(event: FormEvent) {
    event.preventDefault();
    setError('');
    setFound(null);
    try {
      setFound(await api<Found>(`/patients/lookup?mobile=${encodeURIComponent(mobile)}`));
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  // Clear stale results when the number is edited.
  useEffect(() => {
    setFound(null);
  }, [mobile]);

  return (
    <div className="space-y-6">
      <PageTitle title={t('records.title')} intro={t('records.lookupIntro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <form className={`${card} md:grid md:grid-cols-[1fr_auto] md:items-end md:gap-4 md:space-y-0`} onSubmit={find}>
        <TextField label={t('records.lookupMobile')} inputMode="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} />
        <PrimaryButton type="submit" disabled={mobile.trim().length < 8}>{t('records.lookupButton')}</PrimaryButton>
      </form>
      {found ? (
        <div className="space-y-3">
          <p className="font-medium">{found.name} · {found.mobile}</p>
          <RecordList records={found.records} />
        </div>
      ) : null}
      {user && user.role !== 'PATIENT' ? <PatientImport user={user} /> : null}
    </div>
  );
}
