'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { PasswordField, TextField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await api<{ devOtp?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ mobile, purpose: 'RESET_PASSWORD' }),
      });
      setDevOtp(result.devOtp ?? '');
      setStep(2);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await api<{ resetToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile, code, purpose: 'RESET_PASSWORD' }),
      });
      setResetToken(result.resetToken);
      setStep(3);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setError(t('account.mismatch'));
      return;
    }
    setPending(true);
    setError('');
    try {
      await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ resetToken, password }) });
      setDone(true);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title={t('forgot.title')}>
      <p className="mb-4 text-sm text-[var(--muted)]">{t('forgot.intro')}</p>
      {error ? <div className="mb-4"><Notice tone="danger">{error}</Notice></div> : null}
      {devOtp ? <p className="mb-4 text-sm">{t('otp.devCode', { code: devOtp })}</p> : null}
      {done ? <Notice>{t('forgot.done')}</Notice> : null}
      {!done && step === 1 ? (
        <form className="space-y-4" onSubmit={send}>
          <TextField label={t('common.mobile')} inputMode="tel" autoComplete="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} required />
          <PrimaryButton type="submit" disabled={pending} className="w-full">{t('otp.request')}</PrimaryButton>
        </form>
      ) : null}
      {!done && step === 2 ? (
        <form className="space-y-4" onSubmit={verify}>
          <TextField label={t('otp.code')} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} required />
          <PrimaryButton type="submit" disabled={pending} className="w-full">{t('otp.verify')}</PrimaryButton>
        </form>
      ) : null}
      {!done && step === 3 ? (
        <form className="space-y-4" onSubmit={reset}>
          <PasswordField label={t('forgot.newPassword')} autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
          <PasswordField label={t('forgot.confirm')} autoComplete="new-password" minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
          <PrimaryButton type="submit" disabled={pending} className="w-full">{t('forgot.submit')}</PrimaryButton>
        </form>
      ) : null}
      <Link className="mt-4 inline-flex min-h-11 items-center text-sm text-[var(--brand)]" href="/login">{t('otp.back')}</Link>
    </AuthCard>
  );
}
