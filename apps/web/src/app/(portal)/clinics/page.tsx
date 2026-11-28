'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/fields';
import { cardClass, listClass } from '@/components/ui/surface';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { reportFormError } from '@/lib/toast';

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
    api<Clinic[]>('/clinics').then(setClinics).catch((caught) => reportFormError(setError, caught));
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
      reportFormError(setError, caught);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('clinics.title')} intro={t('clinics.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}
      {canCreate ? (
        <form className={cn(cardClass, 'grid gap-4 md:grid-cols-2')} onSubmit={createClinic}>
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
        <p className="text-muted">{t('clinics.empty')}</p>
      ) : (
        <ul className={listClass}>
          {clinics.map((clinic) => (
            <li key={clinic.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div>
                <p className="font-medium">{clinic.name}</p>
                <p className="text-sm text-muted">
                  {clinic.owner?.name ?? t('clinics.noDoctor')}
                  {clinic.manager ? ` · ${t('roles.CLINIC_MANAGER')}: ${clinic.manager.name}` : ''}
                  {' · '}
                  {clinic.isActive ? t('clinics.active') : t('clinics.inactive')}
                </p>
              </div>
              <Button type="button" variant="outline" asChild>
                <Link href={`/clinics/${clinic.id}`}>{t('clinics.manage')}</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
