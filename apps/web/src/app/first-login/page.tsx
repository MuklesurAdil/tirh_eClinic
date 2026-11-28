'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { PasswordField } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { firstZodError, passwordSchema } from '@/lib/form-schemas';
import { t } from '@/lib/i18n';
import { messages } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { focusFirstInvalid, reportFormError, toastSuccess } from '@/lib/toast';

export default function FirstLoginPage() {
  const router = useRouter();
  const { user, ready, establish } = useSession();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace('/login');
    else if (!user.mustChangePassword) router.replace('/dashboard');
  }, [ready, router, user]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    const passwordParsed = passwordSchema.safeParse(password);
    if (!passwordParsed.success) nextErrors.password = firstZodError(passwordParsed.error);
    if (password !== confirm) nextErrors.confirm = messages.fields.passwordMismatch;
    if (Object.keys(nextErrors).length) {
      setFieldError(nextErrors);
      reportFormError(setError, Object.values(nextErrors)[0]!);
      focusFirstInvalid(event.currentTarget as HTMLElement);
      return;
    }
    setPending(true);
    setError('');
    setFieldError({});
    try {
      const result = await api<{ accessToken: string }>('/auth/first-login/password', {
        method: 'POST',
        body: JSON.stringify({ newPassword: password }),
      });
      await establish(result.accessToken);
      toastSuccess(messages.passwordChanged);
      router.replace('/dashboard');
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setPending(false);
    }
  }

  if (!ready || !user?.mustChangePassword) {
    return (
      <AuthCard title={t('firstLogin.title')}>
        <p className="text-sm text-muted">{t('common.loading')}</p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t('firstLogin.title')}>
      <p className="mb-4 text-sm text-muted">{t('firstLogin.intro')}</p>
      {error ? <div className="mb-4"><Notice tone="danger">{error}</Notice></div> : null}
      <form className="space-y-5" onSubmit={onSubmit}>
        <PasswordField
          label={t('firstLogin.newPassword')}
          autoComplete="new-password"
          minLength={8}
          value={password}
          error={fieldError.password}
          onChange={(event) => setPassword(event.target.value)}
          showStrength
          required
        />
        <PasswordField
          label={t('firstLogin.confirm')}
          autoComplete="new-password"
          minLength={8}
          value={confirm}
          error={fieldError.confirm}
          onChange={(event) => setConfirm(event.target.value)}
          required
        />
        <PrimaryButton type="submit" loading={pending} className="w-full">{t('firstLogin.submit')}</PrimaryButton>
      </form>
    </AuthCard>
  );
}
