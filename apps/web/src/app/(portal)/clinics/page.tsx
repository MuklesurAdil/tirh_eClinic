'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { ConfirmDialog } from '@/components/ui/kit';
import { cardClass, listClass } from '@/components/ui/surface';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { reportFormError, toastSuccess } from '@/lib/toast';

type ClinicType = {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
};

type Clinic = {
  id: string;
  name: string;
  isActive: boolean;
  clinicType?: { id: string; name: string } | null;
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
  const [types, setTypes] = useState<ClinicType[]>([]);
  const [clinicTypeId, setClinicTypeId] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [managerName, setManagerName] = useState('');
  const [managerEmail, setManagerEmail] = useState('');
  const [managerMobile, setManagerMobile] = useState('');
  const [newTypeName, setNewTypeName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<Clinic | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canCreate = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';
  const canDelete = canCreate;
  const canManageTypes = user?.role === 'SUPER_ADMIN';
  const activeTypes = types.filter((type) => type.isActive);

  useEffect(() => {
    if (!user || user.role === 'PATIENT') return;
    Promise.all([
      api<Clinic[]>('/clinics'),
      canCreate || canManageTypes ? api<ClinicType[]>('/clinic-types') : Promise.resolve([] as ClinicType[]),
    ])
      .then(([clinicRows, typeRows]) => {
        setClinics(clinicRows);
        setTypes(typeRows);
        const firstActive = typeRows.find((type) => type.isActive);
        if (firstActive) setClinicTypeId((current) => current || firstActive.id);
      })
      .catch((caught) => reportFormError(setError, caught));
  }, [user, canCreate, canManageTypes]);

  if (!user || user.role === 'PATIENT') {
    return (
      <div className="space-y-4">
        <PageTitle title={t('clinics.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  async function refreshTypes() {
    const typeRows = await api<ClinicType[]>('/clinic-types');
    setTypes(typeRows);
    return typeRows;
  }

  async function createClinic(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!clinicTypeId) {
      setError(t('clinics.typeRequired'));
      return;
    }
    try {
      const created = await api<CreatedClinic>('/clinics', {
        method: 'POST',
        body: JSON.stringify({
          name,
          clinicTypeId,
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

  async function addClinicType(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await api('/clinic-types', { method: 'POST', body: JSON.stringify({ name: newTypeName }) });
      setNewTypeName('');
      const typeRows = await refreshTypes();
      const firstActive = typeRows.find((type) => type.isActive);
      if (firstActive && !clinicTypeId) setClinicTypeId(firstActive.id);
      toastSuccess(t('clinics.typesAdded'));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function toggleType(type: ClinicType) {
    setError('');
    try {
      await api(`/clinic-types/${type.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !type.isActive }),
      });
      await refreshTypes();
      toastSuccess(t('clinics.typesUpdated'));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function confirmDeleteClinic() {
    if (!pendingDelete) return;
    setDeleting(true);
    setError('');
    try {
      await api(`/clinics/${pendingDelete.id}`, { method: 'DELETE' });
      setPendingDelete(null);
      setClinics(await api<Clinic[]>('/clinics'));
      toastSuccess(t('clinics.deleted'));
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('clinics.title')} intro={t('clinics.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}

      {canManageTypes ? (
        <section className={cn(cardClass, 'space-y-4')}>
          <div>
            <h2 className="text-lg font-semibold text-ink">{t('clinics.typesTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('clinics.typesIntro')}</p>
          </div>
          <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={addClinicType}>
            <div className="flex-1">
              <TextField
                label={t('clinics.typesName')}
                value={newTypeName}
                onChange={(event) => setNewTypeName(event.target.value)}
                required
              />
            </div>
            <PrimaryButton type="submit">{t('clinics.typesAdd')}</PrimaryButton>
          </form>
          {types.length === 0 ? (
            <p className="text-sm text-muted">{t('clinics.typesEmpty')}</p>
          ) : (
            <ul className={listClass}>
              {types.map((type) => (
                <li key={type.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="font-medium">{type.name}</p>
                    <p className="text-sm text-muted">{type.isActive ? t('clinics.active') : t('clinics.inactive')}</p>
                  </div>
                  <Button type="button" variant="outline" onClick={() => void toggleType(type)}>
                    {type.isActive ? t('clinics.typesDeactivate') : t('clinics.typesActivate')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {canCreate ? (
        <form className={cn(cardClass, 'grid gap-4 md:grid-cols-2')} onSubmit={createClinic}>
          <TextField label={t('clinics.name')} value={name} onChange={(event) => setName(event.target.value)} required />
          <SelectField
            label={t('clinics.type')}
            hint={t('clinics.typeHint')}
            value={clinicTypeId}
            onChange={(event) => setClinicTypeId(event.target.value)}
            required
          >
            <option value="" disabled>
              {t('clinics.typeRequired')}
            </option>
            {activeTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </SelectField>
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
                  {clinic.clinicType?.name ? `${clinic.clinicType.name} · ` : ''}
                  {clinic.owner?.name ?? t('clinics.noDoctor')}
                  {clinic.manager ? ` · ${t('roles.CLINIC_MANAGER')}: ${clinic.manager.name}` : ''}
                  {' · '}
                  {clinic.isActive ? t('clinics.active') : t('clinics.inactive')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" asChild>
                  <Link href={`/clinics/${clinic.id}`}>{t('clinics.manage')}</Link>
                </Button>
                {canDelete ? (
                  <Button type="button" variant="danger" onClick={() => setPendingDelete(clinic)}>
                    {t('clinics.delete')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={t('clinics.deleteTitle')}
        body={t('clinics.deleteBody', { name: pendingDelete?.name ?? '' })}
        confirmLabel={t('clinics.deleteConfirm')}
        pending={deleting}
        onClose={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={() => void confirmDeleteClinic()}
      />
    </div>
  );
}
