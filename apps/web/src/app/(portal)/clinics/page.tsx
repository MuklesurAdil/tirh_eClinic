'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { TextField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type Clinic = {
  id: string;
  name: string;
  isActive: boolean;
  owner?: { id: string; name: string } | null;
  manager?: { id: string; name: string } | null;
};

type CreatedClinic = {
  clinic: Clinic;
  temporaryPassword: string;
};

export default function ClinicsPage() {
  const { user } = useSession();
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [managerName, setManagerName] = useState('');
  const [managerEmail, setManagerEmail] = useState('');
  const [managerMobile, setManagerMobile] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canCreate = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';

  useEffect(() => {
    if (!user || user.role === 'PATIENT') return;
    api<Clinic[]>('/clinics').then(setClinics).catch((caught) => setError(errorText(caught)));
  }, [user]);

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
    setNotice('');
    try {
      const created = await api<CreatedClinic>('/clinics', {
        method: 'POST',
        body: JSON.stringify({
          name,
          address,
          email,
          phone,
          managerName,
          managerEmail,
          managerMobile,
        }),
      });
      setNotice(t('clinics.managerTempPassword', { password: created.temporaryPassword }));
      setName('');
      setAddress('');
      setEmail('');
      setPhone('');
      setManagerName('');
      setManagerEmail('');
      setManagerMobile('');
      setClinics(await api<Clinic[]>('/clinics'));
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('clinics.title')} intro={t('clinics.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}
      {canCreate ? (
        <form className="grid gap-4 rounded-2xl border border-[var(--line)] bg-white p-5 md:grid-cols-2" onSubmit={createClinic}>
          <TextField label={t('clinics.name')} value={name} onChange={(event) => setName(event.target.value)} required />
          <TextField label={t('clinics.email')} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <TextField label={t('clinics.phone')} value={phone} onChange={(event) => setPhone(event.target.value)} required />
          <div className="md:col-span-2">
            <TextField
              label={t('clinics.address')}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              required
            />
          </div>
          <TextField
            label={t('clinics.managerName')}
            value={managerName}
            onChange={(event) => setManagerName(event.target.value)}
            required
          />
          <TextField
            label={t('clinics.managerEmail')}
            type="email"
            value={managerEmail}
            onChange={(event) => setManagerEmail(event.target.value)}
            required
          />
          <TextField
            label={t('clinics.managerMobile')}
            value={managerMobile}
            onChange={(event) => setManagerMobile(event.target.value)}
            required
          />
          <div className="md:col-span-2">
            <PrimaryButton type="submit">{t('clinics.create')}</PrimaryButton>
          </div>
        </form>
      ) : null}
      {clinics.length === 0 ? (
        <p className="text-[var(--muted)]">{t('clinics.empty')}</p>
      ) : (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {clinics.map((clinic) => (
            <li key={clinic.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div>
                <p className="font-medium">{clinic.name}</p>
                <p className="text-sm text-[var(--muted)]">
                  {clinic.owner?.name ?? t('clinics.noDoctor')}
                  {clinic.manager ? ` · ${t('roles.CLINIC_MANAGER')}: ${clinic.manager.name}` : ''}
                  {' · '}
                  {clinic.isActive ? t('clinics.active') : t('clinics.inactive')}
                </p>
              </div>
              <Link
                href={`/clinics/${clinic.id}`}
                className="flex min-h-11 items-center rounded-lg border border-[var(--brand)] px-4 text-sm font-medium text-[var(--brand-dark)]"
              >
                {t('clinics.manage')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
