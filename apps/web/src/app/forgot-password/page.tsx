'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { OtpField } from '@/components/ui/controls';
import { PasswordField, PhoneField } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { firstZodError, mobileSchema, otpSchema, passwordSchema } from '@/lib/form-schemas';
import { t } from '@/lib/i18n';
import { messages } from '@/lib/messages';
import { focusFirstInvalid, reportFormError, toastSuccess } from '@/lib/toast';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    const parsed = mobileSchema.safeParse(mobile);
    if (!parsed.success) {
      setFieldError({ mobile: firstZodError(parsed.error) });
      reportFormError(setError, firstZodError(parsed.error));
      focusFirstInvalid(event.currentTarget as HTMLElement);
      return;
    }
    setPending(true);
    setError('');
    setFieldError({});
    try {
      const result = await api<{ devOtp?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ mobile, purpose: 'RESET_PASSWORD' }),
      });
      setDevOtp(result.devOtp ?? '');
      setStep(2);
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setPending(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    const parsed = otpSchema.safeParse(code);
    if (!parsed.success) {
      setFieldError({ code: firstZodError(parsed.error) });
      reportFormError(setError, firstZodError(parsed.error));
      focusFirstInvalid(event.currentTarget as HTMLElement);
      return;
    }
    setPending(true);
    setError('');
    setFieldError({});
    try {
      const result = await api<{ resetToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile, code, purpose: 'RESET_PASSWORD' }),
      });
      setResetToken(result.resetToken);
      setStep(3);
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setPending(false);
    }
  }

  async function reset(event: FormEvent) {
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
      await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ resetToken, password }) });
      setDone(true);
      toastSuccess(messages.passwordChanged);
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title={t('forgot.title')}>
      <p className="mb-4 text-sm text-muted">{t('forgot.intro')}</p>
      {error ? <div className="mb-4"><Notice tone="danger">{error}</Notice></div> : null}
      {devOtp ? <p className="mb-4 text-sm">{t('otp.devCode', { code: devOtp })}</p> : null}
      {done ? <Notice tone="success">{t('forgot.done')}</Notice> : null}
      {!done && step === 1 ? (
        <form className="space-y-5" onSubmit={send}>
          <PhoneField
            label={t('common.mobile')}
            value={mobile}
            error={fieldError.mobile}
            onChange={(event) => setMobile(event.target.value)}
            required
          />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('otp.request')}</PrimaryButton>
        </form>
      ) : null}
      {!done && step === 2 ? (
        <form className="space-y-5" onSubmit={verify}>
          <OtpField
            label={t('otp.code')}
            value={code}
            error={fieldError.code}
            onChange={setCode}
            onResend={() => {
              void api('/auth/otp/request', {
                method: 'POST',
                body: JSON.stringify({ mobile, purpose: 'RESET_PASSWORD' }),
              }).catch((caught) => reportFormError(setError, caught));
            }}
          />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('otp.verify')}</PrimaryButton>
        </form>
      ) : null}
      {!done && step === 3 ? (
        <form className="space-y-5" onSubmit={reset}>
          <PasswordField
            label={t('forgot.newPassword')}
            autoComplete="new-password"
            minLength={8}
            value={password}
            error={fieldError.password}
            onChange={(event) => setPassword(event.target.value)}
            showStrength
            required
          />
          <PasswordField
            label={t('forgot.confirm')}
            autoComplete="new-password"
            minLength={8}
            value={confirm}
            error={fieldError.confirm}
            onChange={(event) => setConfirm(event.target.value)}
            required
          />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('forgot.submit')}</PrimaryButton>
        </form>
      ) : null}
      <Link className="mt-4 inline-flex min-h-11 items-center text-sm text-brand" href="/login">{t('otp.back')}</Link>
    </AuthCard>
  );
}
