'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { PasswordField, TextField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function AccountPage() {
  const { user, setUser } = useSession();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [regSaved, setRegSaved] = useState(false);

  useEffect(() => {
    setRegistrationNumber(user?.registrationNumber ?? '');
  }, [user?.registrationNumber]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirm) {
      setError(t('account.mismatch'));
      return;
    }
    setError('');
    setSaved(false);
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setSaved(true);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function saveRegistration(event: FormEvent) {
    event.preventDefault();
    setError('');
    setRegSaved(false);
    try {
      const updated = await api<NonNullable<typeof user>>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ registrationNumber: registrationNumber.trim() || null }),
      });
      setUser(updated);
      setRegSaved(true);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <PageTitle title={t('account.title')} />
      <section className="rounded-2xl border border-[var(--line)] bg-white p-5 text-sm">
        <p className="font-medium">{user.name}</p>
        <p className="mt-1 text-[var(--muted)]">{t(`roles.${user.role}`)}</p>
        {user.email ? <p className="mt-2">{user.email}</p> : null}
        {user.mobile ? <p>{user.mobile}</p> : null}
        {user.address ? <p className="mt-2">{user.address}</p> : null}
        {user.role === 'DOCTOR' && user.registrationNumber ? (
          <p className="mt-2">{t('rx.regNo', { number: user.registrationNumber })}</p>
        ) : null}
      </section>

      {user.role === 'DOCTOR' ? (
        <form className="max-w-md space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5" onSubmit={saveRegistration}>
          <h2 className="text-lg font-semibold">{t('account.registrationTitle')}</h2>
          <p className="text-sm text-[var(--muted)]">{t('account.registrationHint')}</p>
          {regSaved ? <Notice>{t('account.registrationSaved')}</Notice> : null}
          <TextField label={t('account.registrationNumber')} value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} maxLength={60} />
          <PrimaryButton type="submit">{t('common.save')}</PrimaryButton>
        </form>
      ) : null}

      <form className="max-w-md space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5" onSubmit={onSubmit}>
        <h2 className="text-lg font-semibold">{t('account.changePassword')}</h2>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {saved ? <Notice>{t('account.saved')}</Notice> : null}
        <PasswordField label={t('account.current')} autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
        <PasswordField label={t('account.newPassword')} autoComplete="new-password" minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
        <PasswordField label={t('account.confirm')} autoComplete="new-password" minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
        <PrimaryButton type="submit">{t('common.save')}</PrimaryButton>
      </form>
    </div>
  );
}
