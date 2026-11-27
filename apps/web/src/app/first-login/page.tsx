'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { PasswordField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function FirstLoginPage() {
  const router = useRouter();
  const { user, ready, establish } = useSession();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace('/login');
    else if (!user.mustChangePassword) router.replace('/dashboard');
  }, [ready, router, user]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setError(t('account.mismatch'));
      return;
    }
    setPending(true);
    setError('');
    try {
      const result = await api<{ accessToken: string }>('/auth/first-login/password', {
        method: 'POST',
        body: JSON.stringify({ newPassword: password }),
      });
      await establish(result.accessToken);
      router.replace('/dashboard');
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  if (!ready || !user?.mustChangePassword) return <p className="p-8">{t('common.loading')}</p>;

  return (
    <AuthCard title={t('firstLogin.title')}>
      <p className="mb-4 text-sm text-[var(--muted)]">{t('firstLogin.intro')}</p>
      {error ? <div className="mb-4"><Notice tone="danger">{error}</Notice></div> : null}
      <form className="space-y-4" onSubmit={onSubmit}>
        <PasswordField label={t('firstLogin.newPassword')} autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
        <PasswordField label={t('firstLogin.confirm')} autoComplete="new-password" minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
        <PrimaryButton type="submit" disabled={pending} className="w-full">{t('firstLogin.submit')}</PrimaryButton>
      </form>
    </AuthCard>
  );
}
