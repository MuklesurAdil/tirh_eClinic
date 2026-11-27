'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Notice, PrimaryButton } from '@/components/shell';
import { TextField } from '@/components/ui/fields';
import { SlotPicker } from '@/components/slot-picker';
import { api, errorText } from '@/lib/api';
import { formatRupees } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type PublicClinic = {
  id: string;
  name: string;
  doctorName: string;
  address: string | null;
  consultationFeePaise: number | null;
};

export default function EmbedBookingPage() {
  const params = useParams<{ clinicId: string }>();
  const clinicId = params.clinicId;
  const { user, ready, establish } = useSession();
  const [clinic, setClinic] = useState<PublicClinic | null>(null);
  const [missing, setMissing] = useState(false);
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [pendingStart, setPendingStart] = useState('');

  useEffect(() => {
    api<PublicClinic>(`/clinics/${clinicId}/public`)
      .then(setClinic)
      .catch(() => setMissing(true));
  }, [clinicId]);

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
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
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api<{ accessToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile, code, purpose: 'LOGIN' }),
      });
      const me = await establish(result.accessToken);
      if (me.role === 'PATIENT' && pendingStart) await book(pendingStart);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  async function book(startsAt: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/appointments', { method: 'POST', body: JSON.stringify({ clinicId, startsAt }) });
      setPendingStart('');
      setMessage(t('embed.booked'));
      setRefreshKey((value) => value + 1);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  function choose(startsAt: string) {
    if (!user) {
      setPendingStart(startsAt);
      setError('');
      setMessage(t('embed.signIn'));
      return;
    }
    if (user.role !== 'PATIENT') {
      setError(t('embed.patientOnly'));
      return;
    }
    void book(startsAt);
  }

  if (missing) {
    return (
      <main id="main" className="mx-auto max-w-lg px-4 py-10">
        <Notice tone="danger">{t('embed.unavailable')}</Notice>
      </main>
    );
  }

  return (
    <main id="main" className="mx-auto flex min-h-screen max-w-lg flex-col px-4 py-10">
      <p className="text-sm font-medium text-[var(--brand)]">{t('appName')}</p>
      <h1 className="mt-2 text-3xl font-semibold">{clinic?.name ?? t('embed.title')}</h1>
      {clinic ? <p className="mt-2 text-[var(--muted)]">{t('embed.intro', { doctor: clinic.doctorName, clinic: clinic.name })}</p> : null}
      {clinic?.address ? <p className="mt-1 text-sm">{clinic.address}</p> : null}
      {clinic?.consultationFeePaise != null ? (
        <p className="mt-1 text-sm">{t('embed.fee', { amount: formatRupees(clinic.consultationFeePaise) })}</p>
      ) : null}

      <div className="mt-6 space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {message ? <Notice>{message}</Notice> : null}
        {!ready ? <p role="status">{t('common.loading')}</p> : null}
        {clinic ? <SlotPicker clinicId={clinic.id} source="public" busy={busy} refreshKey={refreshKey} onPick={choose} /> : null}
        {ready && user && user.role !== 'PATIENT' ? <Notice>{t('embed.patientOnly')}</Notice> : null}
        {ready && !user ? (
          <>
            <h2 className="text-lg font-semibold">{t('embed.signIn')}</h2>
            {devOtp ? <p className="text-sm">{t('otp.devCode', { code: devOtp })}</p> : null}
            {!sent ? (
              <form className="space-y-4" onSubmit={requestCode}>
                <TextField label={t('common.mobile')} inputMode="tel" autoComplete="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} required />
                <PrimaryButton type="submit" disabled={busy} className="w-full">{t('otp.request')}</PrimaryButton>
              </form>
            ) : (
              <form className="space-y-4" onSubmit={verify}>
                <TextField label={t('otp.code')} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} required />
                <PrimaryButton type="submit" disabled={busy} className="w-full">{t('otp.verify')}</PrimaryButton>
              </form>
            )}
            <Link className="inline-flex min-h-11 items-center text-sm text-[var(--brand)]" href={`/register?next=${encodeURIComponent(`/embed/${clinicId}`)}`}>
              {t('embed.newPatient')}
            </Link>
          </>
        ) : null}
      </div>
    </main>
  );
}
