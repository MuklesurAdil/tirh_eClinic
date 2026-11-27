'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { StaffAccess } from '@/components/staff-access';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { TextArea, TextField } from '@/components/ui/fields';
import { WindowEditor, type WindowRow } from '@/components/window-editor';
import { api, errorText } from '@/lib/api';
import { formatRupees } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type Timing = { weekday: number; open: string; close: string };
type Clinic = {
  id: string;
  name: string;
  ownerId: string;
  address: string | null;
  specialities: string[];
  timings: Timing[] | null;
  logoUrl: string | null;
  consultationFeePaise: number | null;
  modules?: Record<string, boolean>;
  smsQuota?: number | null;
};
type AvailabilityResponse = { windows: { weekday: number; start: string; end: string; slotMinutes: number }[] };

const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';

export default function ClinicSettingsPage() {
  const { user } = useSession();
  const params = useParams<{ id: string }>();
  const clinicId = params.id;
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [address, setAddress] = useState('');
  const [specialities, setSpecialities] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [timings, setTimings] = useState<WindowRow[]>([]);
  const [windows, setWindows] = useState<WindowRow[]>([]);
  const [fee, setFee] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [modules, setModules] = useState({ appointments: true, queue: true, records: true, consult: true, billing: true });
  const [smsQuota, setSmsQuota] = useState('');

  const isOwner = user?.role === 'DOCTOR' && clinic?.ownerId === user.id;
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';
  const canEdit = isOwner || isAdmin;

  useEffect(() => {
    if (!user || user.role === 'PATIENT') return;
    let active = true;
    Promise.all([
      api<Clinic>(`/clinics/${clinicId}`),
      api<AvailabilityResponse>(`/clinics/${clinicId}/availability`),
    ])
      .then(([loaded, availability]) => {
        if (!active) return;
        setClinic(loaded);
        setAddress(loaded.address ?? '');
        setSpecialities(loaded.specialities.join(', '));
        setLogoUrl(loaded.logoUrl ?? '');
        setTimings((loaded.timings ?? []).map((row) => ({ weekday: row.weekday, start: row.open, end: row.close, slotMinutes: 15 })));
        setWindows(availability.windows.map((row) => ({ ...row })));
        setFee(loaded.consultationFeePaise == null ? '' : String(loaded.consultationFeePaise / 100));
        setModules({
          appointments: loaded.modules?.appointments !== false,
          queue: loaded.modules?.queue !== false,
          records: loaded.modules?.records !== false,
          consult: loaded.modules?.consult !== false,
          billing: loaded.modules?.billing !== false,
        });
        setSmsQuota(loaded.smsQuota == null ? '' : String(loaded.smsQuota));
      })
      .catch((caught) => {
        if (active) setError(errorText(caught));
      });
    return () => {
      active = false;
    };
  }, [clinicId, user]);

  if (!user || user.role === 'PATIENT') {
    return (
      <div className="space-y-4">
        <PageTitle title={t('clinics.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  async function run(action: () => Promise<void>, done: string) {
    setError('');
    setMessage('');
    try {
      await action();
      setMessage(done);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  function saveProfile(event: FormEvent) {
    event.preventDefault();
    return run(async () => {
      const updated = await api<Clinic>(`/clinics/${clinicId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          address,
          specialities: specialities.split(',').map((item) => item.trim()).filter(Boolean),
          logoUrl,
          timings: timings.length ? timings.map((row) => ({ weekday: row.weekday, open: row.start, close: row.end })) : null,
        }),
      });
      setClinic(updated);
    }, t('clinics.profileSaved'));
  }

  function saveFee(event: FormEvent) {
    event.preventDefault();
    return run(async () => {
      const result = await api<{ consultationFeePaise: number }>(`/clinics/${clinicId}/consultation-fee`, {
        method: 'PUT',
        body: JSON.stringify({ feePaise: Math.round(Number(fee) * 100) }),
      });
      setClinic((current) => (current ? { ...current, consultationFeePaise: result.consultationFeePaise } : current));
    }, t('clinics.feeSaved'));
  }

  function saveAvailability(event: FormEvent) {
    event.preventDefault();
    return run(async () => {
      const result = await api<AvailabilityResponse>(`/clinics/${clinicId}/availability`, {
        method: 'PUT',
        body: JSON.stringify({ windows }),
      });
      setWindows(result.windows.map((row) => ({ ...row })));
    }, t('clinics.availabilitySaved'));
  }

  return (
    <div className="space-y-6">
      <Link href="/clinics" className="text-sm font-medium text-[var(--brand-dark)]">{t('clinics.back')}</Link>
      <PageTitle title={clinic?.name ?? t('clinics.title')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      {clinic && !canEdit ? <Notice>{t('clinics.readOnly')}</Notice> : null}

      {clinic ? (
        <>
          <form className={card} onSubmit={saveProfile}>
            <h2 className="text-lg font-semibold">{t('clinics.profileTitle')}</h2>
            <TextArea label={t('clinics.address')} rows={3} value={address} disabled={!canEdit} onChange={(event) => setAddress(event.target.value)} />
            <TextField label={`${t('clinics.specialities')} (${t('clinics.specialitiesHint')})`} value={specialities} disabled={!canEdit} onChange={(event) => setSpecialities(event.target.value)} />
            <TextField label={t('clinics.logoUrl')} type="url" value={logoUrl} disabled={!canEdit} onChange={(event) => setLogoUrl(event.target.value)} />
            <div className="space-y-2">
              <h3 className="font-medium">{t('clinics.timingsTitle')}</h3>
              <p className="text-sm text-[var(--muted)]">{t('clinics.timingsHint')}</p>
              <WindowEditor rows={timings} onChange={setTimings} withSlot={false} disabled={!canEdit} />
            </div>
            {canEdit ? <PrimaryButton type="submit">{t('clinics.saveProfile')}</PrimaryButton> : null}
          </form>

          {canEdit ? <ShareClinic clinicId={clinicId} /> : null}

          <form className={card} onSubmit={saveFee}>
            <h2 className="text-lg font-semibold">{t('clinics.feeTitle')}</h2>
            <p className="text-sm text-[var(--muted)]">{t('clinics.feeHint')}</p>
            <p className="font-medium">
              {clinic.consultationFeePaise == null
                ? t('clinics.feeNotSet')
                : t('clinics.feeCurrent', { amount: formatRupees(clinic.consultationFeePaise) })}
            </p>
            {isOwner ? (
              <>
                <TextField
                  label={t('clinics.feeAmount')}
                  type="number"
                  min={0}
                  max={100000}
                  step="0.01"
                  inputMode="decimal"
                  value={fee}
                  onChange={(event) => setFee(event.target.value)}
                  required
                />
                <PrimaryButton type="submit">{t('clinics.saveFee')}</PrimaryButton>
              </>
            ) : null}
          </form>

          <form className={card} onSubmit={saveAvailability}>
            <h2 className="text-lg font-semibold">{t('clinics.availabilityTitle')}</h2>
            <p className="text-sm text-[var(--muted)]">{t('clinics.availabilityHint')}</p>
            {windows.length === 0 ? <p className="text-[var(--muted)]">{t('clinics.noWindows')}</p> : null}
            <WindowEditor rows={windows} onChange={setWindows} withSlot disabled={!canEdit} />
            {canEdit ? <PrimaryButton type="submit">{t('clinics.saveAvailability')}</PrimaryButton> : null}
          </form>

          {user.role !== 'STAFF' ? (
            <>
              <section className={card}>
                <h2 className="text-lg font-semibold">{t('clinics.formsLink')}</h2>
                <Link href={`/clinics/${clinicId}/forms`} className="inline-flex min-h-11 items-center rounded-lg border border-[var(--brand)] px-4 font-medium text-[var(--brand-dark)]">
                  {t('clinics.formsLink')}
                </Link>
              </section>
              <StaffAccess clinicId={clinicId} canEdit={canEdit} />
              {isAdmin ? (
                <form
                  className={card}
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setError('');
                    setMessage('');
                    try {
                      await api(`/clinics/${clinicId}/plan`, {
                        method: 'PUT',
                        body: JSON.stringify({ modules, smsQuota: smsQuota.trim() === '' ? null : Number(smsQuota) }),
                      });
                      setMessage(t('clinics.planSaved'));
                    } catch (caught) {
                      setError(errorText(caught));
                    }
                  }}
                >
                  <h2 className="text-lg font-semibold">{t('clinics.planTitle')}</h2>
                  <p className="text-sm text-[var(--muted)]">{t('clinics.planHint')}</p>
                  <div className="flex flex-wrap gap-4">
                    {(Object.keys(modules) as Array<keyof typeof modules>).map((key) => (
                      <Checkbox
                        key={key}
                        label={t(`clinics.module.${key}`)}
                        checked={modules[key]}
                        onChange={(event) => setModules((current) => ({ ...current, [key]: event.target.checked }))}
                      />
                    ))}
                  </div>
                  <TextField label={t('clinics.smsQuota')} inputMode="numeric" value={smsQuota} onChange={(event) => setSmsQuota(event.target.value)} />
                  <PrimaryButton type="submit">{t('clinics.savePlan')}</PrimaryButton>
                </form>
              ) : null}
              {isOwner || isAdmin ? (
                <section className={card}>
                  <h2 className="text-lg font-semibold">{t('clinics.exportTitle')}</h2>
                  <p className="text-sm text-[var(--muted)]">{t('clinics.exportHint')}</p>
                  <PrimaryButton
                    onClick={async () => {
                      setError('');
                      try {
                        const data = await api<unknown>(`/clinics/${clinicId}/export`);
                        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = 'clinic-export.json';
                        link.click();
                        URL.revokeObjectURL(url);
                      } catch (caught) {
                        setError(errorText(caught));
                      }
                    }}
                  >
                    {t('clinics.export')}
                  </PrimaryButton>
                </section>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function ShareClinic({ clinicId }: { clinicId: string }) {
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const booking = origin ? `${origin}/embed/${clinicId}` : '';
  const board = origin ? `${origin}/board/${clinicId}` : '';
  const frame = booking
    ? `<iframe src="${booking}" title="Book an appointment" style="width:100%;min-height:720px;border:0"></iframe>`
    : '';

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{t('queue.embedLink')}</h2>
      <p className="text-sm text-[var(--muted)]">{t('queue.embedHint')}</p>
      {booking ? <p className="break-all text-sm"><a className="text-[var(--brand-dark)]" href={booking}>{booking}</a></p> : null}
      {board ? <p className="break-all text-sm"><a className="text-[var(--brand-dark)]" href={board}>{t('queue.boardLink')}</a></p> : null}
      <TextArea label={t('queue.embedLink')} rows={3} readOnly value={frame} />
      <Button
        type="button"
        variant="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(frame);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? t('queue.embedCopied') : t('queue.embedCopy')}
      </Button>
    </section>
  );
}
