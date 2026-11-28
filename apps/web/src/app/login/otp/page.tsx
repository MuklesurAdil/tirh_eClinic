'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { OtpField } from '@/components/ui/controls';
import { PhoneField } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { firstZodError, mobileSchema, otpSchema } from '@/lib/form-schemas';
import { t } from '@/lib/i18n';
import { safeReturnPath } from '@/lib/return-path';
import { useSession } from '@/lib/session';
import { focusFirstInvalid, reportFormError, toastSuccess } from '@/lib/toast';

export default function OtpLoginPage() {
  const router = useRouter();
  const [nextPath, setNextPath] = useState('/dashboard');
  useEffect(() => {
    setNextPath(safeReturnPath(new URLSearchParams(window.location.search).get('next')));
  }, []);
  const { establish } = useSession();
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function requestCode(event: FormEvent) {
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
        body: JSON.stringify({ mobile, purpose: 'LOGIN' }),
      });
      setDevOtp(result.devOtp ?? '');
      setSent(true);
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
      const result = await api<{ accessToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile, code, purpose: 'LOGIN' }),
      });
      await establish(result.accessToken);
      toastSuccess('Signed in.');
      router.replace(nextPath);
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title={t('otp.title')}>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {devOtp ? <p className="mt-3 text-sm">{t('otp.devCode', { code: devOtp })}</p> : null}
      {!sent ? (
        <form className="mt-4 space-y-5" onSubmit={requestCode}>
          <PhoneField
            label={t('common.mobile')}
            value={mobile}
            error={fieldError.mobile}
            onChange={(event) => setMobile(event.target.value)}
            required
          />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('otp.request')}</PrimaryButton>
        </form>
      ) : (
        <form className="mt-4 space-y-5" onSubmit={verify}>
          <OtpField
            label={t('otp.code')}
            value={code}
            error={fieldError.code}
            onChange={setCode}
            onResend={() => {
              void api('/auth/otp/request', {
                method: 'POST',
                body: JSON.stringify({ mobile, purpose: 'LOGIN' }),
              }).catch((caught) => reportFormError(setError, caught));
            }}
          />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('otp.verify')}</PrimaryButton>
        </form>
      )}
      <Link className="mt-4 inline-flex min-h-11 items-center text-sm text-brand" href="/login">{t('otp.back')}</Link>
    </AuthCard>
  );
}
