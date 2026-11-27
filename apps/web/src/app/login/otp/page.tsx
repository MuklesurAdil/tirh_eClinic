'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { TextField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { safeReturnPath } from '@/lib/return-path';
import { useSession } from '@/lib/session';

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
  const [pending, setPending] = useState(false);

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await api<{ devOtp?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ mobile, purpose: 'LOGIN' }),
      });
      setDevOtp(result.devOtp ?? '');
      setSent(true);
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
      const result = await api<{ accessToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile, code, purpose: 'LOGIN' }),
      });
      await establish(result.accessToken);
      router.replace(nextPath);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title={t('otp.title')}>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {devOtp ? <p className="mt-3 text-sm">{t('otp.devCode', { code: devOtp })}</p> : null}
      {!sent ? (
        <form className="mt-4 space-y-4" onSubmit={requestCode}>
          <TextField label={t('common.mobile')} inputMode="tel" autoComplete="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} required />
          <PrimaryButton type="submit" disabled={pending} className="w-full">{t('otp.request')}</PrimaryButton>
        </form>
      ) : (
        <form className="mt-4 space-y-4" onSubmit={verify}>
          <TextField label={t('otp.code')} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} required />
          <PrimaryButton type="submit" disabled={pending} className="w-full">{t('otp.verify')}</PrimaryButton>
        </form>
      )}
      <Link className="mt-4 inline-flex min-h-11 items-center text-sm text-[var(--brand)]" href="/login">{t('otp.back')}</Link>
    </AuthCard>
  );
}
