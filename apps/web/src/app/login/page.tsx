'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { PasswordField, TextField } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { messages } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { reportFormError, toastSuccess } from '@/lib/toast';

export default function LoginPage() {
  const router = useRouter();
  const { establish } = useSession();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await api<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      const me = await establish(result.accessToken);
      toastSuccess(messages.signedIn);
      router.replace(me.mustChangePassword ? '/first-login' : '/dashboard');
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title={t('login.title')}>
      <form className="space-y-6" onSubmit={onSubmit}>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <TextField
          label={t('login.identifier')}
          autoComplete="username"
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          className="h-14 min-h-14 px-4 text-base"
          required
        />
        <PasswordField
          label={t('common.password')}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="h-14 min-h-14 px-4 text-base"
          required
        />
        <PrimaryButton type="submit" loading={pending} className="h-[52px] min-h-[52px] w-full text-base">
          {t('login.submit')}
        </PrimaryButton>
      </form>
      <div className="mt-4 flex flex-col gap-2 text-sm">
        <Link className="inline-flex min-h-11 items-center text-brand" href="/login/otp">{t('login.otp')}</Link>
        <Link className="inline-flex min-h-11 items-center text-brand" href="/forgot-password">{t('login.forgot')}</Link>
        <Link className="inline-flex min-h-11 items-center text-brand" href="/register">{t('login.register')}</Link>
      </div>
    </AuthCard>
  );
}
