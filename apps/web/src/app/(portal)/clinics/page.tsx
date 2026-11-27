'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { SelectField, TextField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useSession, type SessionUser } from '@/lib/session';

type Clinic = { id: string; name: string; isActive: boolean; owner?: { id: string; name: string } };

export default function ClinicsPage() {
  const { user } = useSession();
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [doctors, setDoctors] = useState<SessionUser[]>([]);
  const [name, setName] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [error, setError] = useState('');
  const canCreate = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';

  useEffect(() => {
    if (!user || user.role === 'PATIENT') return;
    api<Clinic[]>('/clinics').then(setClinics).catch((caught) => setError(errorText(caught)));
    if (canCreate) {
      api<SessionUser[]>('/users')
        .then((people) => {
          const nextDoctors = people.filter((person) => person.role === 'DOCTOR' && person.isActive);
          setDoctors(nextDoctors);
          if (nextDoctors[0]) setOwnerId(nextDoctors[0].id);
        })
        .catch((caught) => setError(errorText(caught)));
    }
  }, [canCreate, user]);

  if (!user || user.role === 'PATIENT') {
    return (
      <div className="space-y-4">
        <PageTitle title={t('clinics.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  async function createClinic(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await api('/clinics', { method: 'POST', body: JSON.stringify({ name, ownerId }) });
      setName('');
      setClinics(await api<Clinic[]>('/clinics'));
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('clinics.title')} intro={t('clinics.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {canCreate ? (
        doctors.length === 0 ? <Notice>{t('clinics.needDoctor')}</Notice> : (
          <form className="grid gap-4 rounded-2xl border border-[var(--line)] bg-white p-5 md:grid-cols-2" onSubmit={createClinic}>
            <TextField label={t('clinics.name')} value={name} onChange={(event) => setName(event.target.value)} required />
            <SelectField label={t('clinics.owner')} value={ownerId} onChange={(event) => setOwnerId(event.target.value)} required>
              {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
            </SelectField>
            <div className="md:col-span-2">
              <PrimaryButton type="submit">{t('clinics.create')}</PrimaryButton>
            </div>
          </form>
        )
      ) : null}
      {clinics.length === 0 ? <p className="text-[var(--muted)]">{t('clinics.empty')}</p> : (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {clinics.map((clinic) => (
            <li key={clinic.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div>
                <p className="font-medium">{clinic.name}</p>
                <p className="text-sm text-[var(--muted)]">{clinic.owner?.name} · {clinic.isActive ? t('clinics.active') : t('clinics.inactive')}</p>
              </div>
              <Link href={`/clinics/${clinic.id}`} className="flex min-h-11 items-center rounded-lg border border-[var(--brand)] px-4 text-sm font-medium text-[var(--brand-dark)]">
                {t('clinics.manage')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
