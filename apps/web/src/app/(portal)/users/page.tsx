'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { ConfirmDialog, DataTable } from '@/components/ui/kit';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useSession, type RoleName, type SessionUser } from '@/lib/session';
import { cn } from '@/lib/cn';
import { cardClass } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';

type Clinic = { id: string; name: string };
type CreatedUser = { user: SessionUser; temporaryPassword?: string };

export default function UsersPage() {
  const { user } = useSession();
  const [people, setPeople] = useState<SessionUser[]>([]);
  const [pending, setPending] = useState<SessionUser[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [role, setRole] = useState<RoleName>('DOCTOR');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [clinicId, setClinicId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pendingPerson, setPendingPerson] = useState<SessionUser | null>(null);

  const isManager = Boolean(user?.isClinicManager);
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';
  const roles: RoleName[] = isManager
    ? ['DOCTOR', 'STAFF']
    : user?.role === 'SUPER_ADMIN'
      ? ['ADMIN', 'DOCTOR', 'STAFF']
      : user?.role === 'ADMIN'
        ? ['DOCTOR', 'STAFF']
        : ['STAFF'];

  async function load() {
    const [nextPeople, nextClinics] = await Promise.all([
      api<SessionUser[]>('/users'),
      api<Clinic[]>('/clinics').catch(() => []),
    ]);
    setPeople(nextPeople);
    setClinics(nextClinics);
    if (!clinicId && nextClinics[0]) setClinicId(nextClinics[0].id);
    if (isAdmin) {
      setPending(await api<SessionUser[]>('/users/pending'));
    }
  }

  useEffect(() => {
    if (!user) return;
    const allowed =
      user.role === 'SUPER_ADMIN' ||
      user.role === 'ADMIN' ||
      (user.role === 'DOCTOR' && user.permissions.includes('CAN_CREATE_STAFF')) ||
      Boolean(user.isClinicManager);
    if (!allowed) return;
    load().catch((caught) => reportFormError(setError, caught));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function createUser(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      if (isManager) {
        const targetClinic = clinicId || user?.clinicIds[0];
        if (!targetClinic) throw new Error('CLINIC_REQUIRED');
        await api(`/clinics/${targetClinic}/account-requests`, {
          method: 'POST',
          body: JSON.stringify({ role, name, email, mobile }),
        });
        setNotice(t('users.requestSent'));
      } else {
        const created = await api<CreatedUser>('/users', {
          method: 'POST',
          body: JSON.stringify({ role, name, email, mobile, clinicId: role === 'STAFF' ? clinicId : undefined }),
        });
        if (created.temporaryPassword) {
          setNotice(t('users.tempPassword', { password: created.temporaryPassword }));
        }
      }
      setName('');
      setEmail('');
      setMobile('');
      await load();
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function decide(person: SessionUser, decision: 'APPROVE' | 'REJECT') {
    const result = await api<{ user: SessionUser; temporaryPassword?: string }>(`/users/${person.id}/approval`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    if (result.temporaryPassword) {
      setNotice(t('users.tempPassword', { password: result.temporaryPassword }));
    } else {
      setNotice(t(decision === 'APPROVE' ? 'users.approved' : 'users.rejected'));
    }
    await load();
  }

  async function togglePermission(person: SessionUser) {
    const granted = person.permissions.includes('CAN_CREATE_STAFF');
    const path = granted ? `/users/${person.id}/permissions/can-create-staff/revoke` : `/users/${person.id}/permissions/can-create-staff`;
    await api(path, { method: 'POST' });
    await load();
  }

  async function setActive(person: SessionUser) {
    await api(`/users/${person.id}/${person.isActive ? 'deactivate' : 'reactivate'}`, { method: 'POST' });
    await load();
  }

  if (!user) return null;
  const canManage =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    (user.role === 'DOCTOR' && user.permissions.includes('CAN_CREATE_STAFF')) ||
    Boolean(user.isClinicManager);
  if (!canManage) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('users.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }
  const canGrant = user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';

  return (
    <div className="space-y-6">
      <PageTitle title={t('users.title')} intro={isManager ? t('users.managerIntro') : t('users.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}

      {isAdmin && pending.length > 0 ? (
        <section className={cn(cardClass, 'space-y-3')}>
          <h2 className="text-lg font-semibold">{t('users.pendingTitle')}</h2>
          <ul className="divide-y divide-line">
            {pending.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{person.name}</p>
                  <p className="text-sm text-muted">
                    {t(`roles.${person.role}`)} · {person.email || person.mobile}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => decide(person, 'APPROVE').catch((caught) => reportFormError(setError, caught))}>
                    {t('users.approve')}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => decide(person, 'REJECT').catch((caught) => reportFormError(setError, caught))}>
                    {t('users.reject')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form className={cn(cardClass, 'grid gap-4 md:grid-cols-2')} onSubmit={createUser}>
        <SelectField label={t('users.role')} value={role} onChange={(event) => setRole(event.target.value as RoleName)}>
          {roles.map((item) => (
            <option key={item} value={item}>
              {t(`roles.${item}`)}
            </option>
          ))}
        </SelectField>
        <TextField label={t('common.name')} value={name} onChange={(event) => setName(event.target.value)} required />
        <TextField label={t('common.email')} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <TextField label={t('common.mobile')} value={mobile} onChange={(event) => setMobile(event.target.value)} />
        {!isManager && role === 'STAFF' ? (
          <SelectField label={t('users.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)} required>
            {clinics.map((clinic) => (
              <option key={clinic.id} value={clinic.id}>
                {clinic.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        <div className="md:col-span-2">
          <PrimaryButton type="submit">{isManager ? t('users.request') : t('users.create')}</PrimaryButton>
        </div>
      </form>
      <DataTable
        rows={people}
        empty={t('users.empty')}
        searchText={(person) => `${person.name} ${person.email ?? ''} ${person.mobile ?? ''} ${person.role}`}
        columns={[
          { key: 'name', header: t('common.name'), cell: (person) => person.name, sortValue: (person) => person.name },
          {
            key: 'role',
            header: t('users.role'),
            cell: (person) =>
              person.isClinicManager ? t('roles.CLINIC_MANAGER') : t(`roles.${person.role}`),
            sortValue: (person) => (person.isClinicManager ? 'CLINIC_MANAGER' : person.role),
          },
          {
            key: 'approval',
            header: t('users.approvalLabel'),
            cell: (person) => t(`users.approval.${person.approvalStatus ?? 'APPROVED'}`),
          },
          { key: 'contact', header: t('common.email'), cell: (person) => person.email || person.mobile },
          { key: 'status', header: t('clinics.active'), cell: (person) => (person.isActive ? t('clinics.active') : t('clinics.inactive')) },
        ]}
        actions={(person) => (
          <>
            {canGrant && person.role === 'DOCTOR' ? (
              <Button type="button" variant="outline" onClick={() => togglePermission(person).catch((caught) => reportFormError(setError, caught))}>
                {person.permissions.includes('CAN_CREATE_STAFF') ? t('users.revoke') : t('users.grant')}
              </Button>
            ) : null}
            {!isManager && person.id !== user.id && person.role !== 'SUPER_ADMIN' ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (person.isActive) setPendingPerson(person);
                  else setActive(person).catch((caught) => reportFormError(setError, caught));
                }}
              >
                {person.isActive ? t('users.deactivate') : t('users.reactivate')}
              </Button>
            ) : null}
          </>
        )}
      />
      <ConfirmDialog
        open={Boolean(pendingPerson)}
        title={t('users.deactivate')}
        body={pendingPerson?.name ?? ''}
        confirmLabel={t('users.deactivate')}
        onClose={() => setPendingPerson(null)}
        onConfirm={() => {
          const person = pendingPerson;
          setPendingPerson(null);
          if (person) setActive(person).catch((caught) => reportFormError(setError, caught));
        }}
      />
    </div>
  );
}
