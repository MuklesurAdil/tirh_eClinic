'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { ConfirmDialog, DataTable } from '@/components/ui/kit';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useSession, type RoleName, type SessionUser } from '@/lib/session';

type Clinic = { id: string; name: string };
type CreatedUser = { user: SessionUser; temporaryPassword: string };

export default function UsersPage() {
  const { user } = useSession();
  const [people, setPeople] = useState<SessionUser[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [role, setRole] = useState<RoleName>('DOCTOR');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [clinicId, setClinicId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pendingPerson, setPendingPerson] = useState<SessionUser | null>(null);

  const roles: RoleName[] = user?.role === 'SUPER_ADMIN' ? ['ADMIN', 'DOCTOR', 'STAFF'] : user?.role === 'ADMIN' ? ['DOCTOR', 'STAFF'] : ['STAFF'];

  async function load() {
    const [nextPeople, nextClinics] = await Promise.all([
      api<SessionUser[]>('/users'),
      api<Clinic[]>('/clinics').catch(() => []),
    ]);
    setPeople(nextPeople);
    setClinics(nextClinics);
    if (!clinicId && nextClinics[0]) setClinicId(nextClinics[0].id);
  }

  useEffect(() => {
    if (!user) return;
    const allowed =
      user.role === 'SUPER_ADMIN' || user.role === 'ADMIN' || (user.role === 'DOCTOR' && user.permissions.includes('CAN_CREATE_STAFF'));
    if (!allowed) return;
    load().catch((caught) => setError(errorText(caught)));
    // The list is loaded once when the signed-in user is available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function createUser(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const created = await api<CreatedUser>('/users', {
        method: 'POST',
        body: JSON.stringify({ role, name, email, mobile, clinicId: role === 'STAFF' ? clinicId : undefined }),
      });
      setNotice(t('users.tempPassword', { password: created.temporaryPassword }));
      setName('');
      setEmail('');
      setMobile('');
      await load();
    } catch (caught) {
      setError(errorText(caught));
    }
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
    user.role === 'SUPER_ADMIN' || user.role === 'ADMIN' || (user.role === 'DOCTOR' && user.permissions.includes('CAN_CREATE_STAFF'));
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
      <PageTitle title={t('users.title')} intro={t('users.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}
      <form className="grid gap-4 rounded-control border border-line bg-paper p-5 shadow-card md:grid-cols-2" onSubmit={createUser}>
        <SelectField label={t('users.role')} value={role} onChange={(event) => setRole(event.target.value as RoleName)}>
          {roles.map((item) => <option key={item} value={item}>{t(`roles.${item}`)}</option>)}
        </SelectField>
        <TextField label={t('common.name')} value={name} onChange={(event) => setName(event.target.value)} required />
        <TextField label={t('common.email')} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <TextField label={t('common.mobile')} value={mobile} onChange={(event) => setMobile(event.target.value)} />
        {role === 'STAFF' ? (
          <SelectField label={t('users.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)} required>
            {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
          </SelectField>
        ) : null}
        <div className="md:col-span-2">
          <PrimaryButton type="submit">{t('users.create')}</PrimaryButton>
        </div>
      </form>
      <DataTable
        rows={people}
        empty={t('users.empty')}
        searchText={(person) => `${person.name} ${person.email ?? ''} ${person.mobile ?? ''} ${person.role}`}
        columns={[
          { key: 'name', header: t('common.name'), cell: (person) => person.name, sortValue: (person) => person.name },
          { key: 'role', header: t('users.role'), cell: (person) => t(`roles.${person.role}`), sortValue: (person) => person.role },
          { key: 'contact', header: t('common.email'), cell: (person) => person.email || person.mobile },
          { key: 'status', header: t('clinics.active'), cell: (person) => (person.isActive ? t('clinics.active') : t('clinics.inactive')) },
        ]}
        actions={(person) => (
          <>
            {canGrant && person.role === 'DOCTOR' ? (
              <Button type="button" variant="outline" onClick={() => togglePermission(person).catch((caught) => setError(errorText(caught)))}>
                {person.permissions.includes('CAN_CREATE_STAFF') ? t('users.revoke') : t('users.grant')}
              </Button>
            ) : null}
            {person.id !== user.id && person.role !== 'SUPER_ADMIN' ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (person.isActive) setPendingPerson(person);
                  else setActive(person).catch((caught) => setError(errorText(caught)));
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
          if (person) setActive(person).catch((caught) => setError(errorText(caught)));
        }}
      />
    </div>
  );
}
