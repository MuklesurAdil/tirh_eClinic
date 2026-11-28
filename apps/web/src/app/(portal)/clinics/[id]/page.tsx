'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { StaffAccess } from '@/components/staff-access';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { SelectField, TextArea, TextField } from '@/components/ui/fields';
import { WindowEditor, type WindowRow } from '@/components/window-editor';
import { api } from '@/lib/api';
import { formatRupees } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { cardClass as card } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';

type Timing = { weekday: number; open: string; close: string };
type Clinic = {
  id: string;
  name: string;
  ownerId: string | null;
  managerId?: string | null;
  clinicType?: { id: string; name: string } | null;
  address: string | null;
  email?: string | null;
  phone?: string | null;
  sharePrescriptions?: boolean;
  specialities: string[];
  timings: Timing[] | null;
  logoUrl: string | null;
  consultationFeePaise: number | null;
  modules?: Record<string, boolean>;
  smsQuota?: number | null;
};
type AvailabilityResponse = { windows: { weekday: number; start: string; end: string; slotMinutes: number }[] };


export default function ClinicSettingsPage() {
  const { user } = useSession();
  const params = useParams<{ id: string }>();
  const clinicId = params.id;
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [specialities, setSpecialities] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [timings, setTimings] = useState<WindowRow[]>([]);
  const [windows, setWindows] = useState<WindowRow[]>([]);
  const [fee, setFee] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sharePrescriptions, setSharePrescriptions] = useState(false);
  const [modules, setModules] = useState({ appointments: true, queue: true, records: true, consult: true, billing: true });
  const [smsQuota, setSmsQuota] = useState('');

  const isOwner = user?.role === 'DOCTOR' && clinic?.ownerId === user.id;
  const isManager = Boolean(user?.isClinicManager && clinic?.managerId === user.id);
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';
  const canEdit = isOwner || isAdmin || isManager;
  const hasDoctor = Boolean(clinic?.ownerId);
  const canEditAvailability = (isOwner || isAdmin || isManager) && hasDoctor;

  useEffect(() => {
    if (!user || user.role === 'PATIENT') return;
    let active = true;
    (async () => {
      try {
        const loaded = await api<Clinic>(`/clinics/${clinicId}`);
        if (!active) return;
        setClinic(loaded);
        setAddress(loaded.address ?? '');
        setEmail(loaded.email ?? '');
        setPhone(loaded.phone ?? '');
        setSharePrescriptions(Boolean(loaded.sharePrescriptions));
        setSpecialities(loaded.specialities.join(', '));
        setLogoUrl(loaded.logoUrl ?? '');
        setTimings((loaded.timings ?? []).map((row) => ({ weekday: row.weekday, start: row.open, end: row.close, slotMinutes: 15 })));
        setFee(loaded.consultationFeePaise == null ? '' : String(loaded.consultationFeePaise / 100));
        setModules({
          appointments: loaded.modules?.appointments !== false,
          queue: loaded.modules?.queue !== false,
          records: loaded.modules?.records !== false,
          consult: loaded.modules?.consult !== false,
          billing: loaded.modules?.billing !== false,
        });
        setSmsQuota(loaded.smsQuota == null ? '' : String(loaded.smsQuota));
        if (loaded.ownerId) {
          const availability = await api<AvailabilityResponse>(`/clinics/${clinicId}/availability`);
          if (active) setWindows(availability.windows.map((row) => ({ ...row })));
        } else if (active) {
          setWindows([]);
        }
      } catch (caught) {
        if (active) reportFormError(setError, caught);
      }
    })();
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
      reportFormError(setError, caught);
    }
  }

  function saveProfile(event: FormEvent) {
    event.preventDefault();
    return run(async () => {
      const updated = await api<Clinic>(`/clinics/${clinicId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          address,
          email,
          phone,
          specialities: specialities.split(',').map((item) => item.trim()).filter(Boolean),
          logoUrl,
          timings: timings.length ? timings.map((row) => ({ weekday: row.weekday, open: row.start, close: row.end })) : null,
        }),
      });
      setClinic(updated);
      setEmail(updated.email ?? '');
      setPhone(updated.phone ?? '');
    }, t('clinics.profileSaved'));
  }

  function saveShare(next: boolean) {
    return run(async () => {
      const updated = await api<{ id: string; sharePrescriptions: boolean }>(`/clinics/${clinicId}/share-prescriptions`, {
        method: 'PUT',
        body: JSON.stringify({ sharePrescriptions: next }),
      });
      setSharePrescriptions(updated.sharePrescriptions);
      setClinic((current) => (current ? { ...current, sharePrescriptions: updated.sharePrescriptions } : current));
    }, t('clinics.shareSaved'));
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
      <Link href="/clinics" className="text-sm font-medium text-brand-dark">{t('clinics.back')}</Link>
      <PageTitle
        title={clinic?.name ?? t('clinics.title')}
        intro={clinic?.clinicType?.name ? `${t('clinics.type')}: ${clinic.clinicType.name}` : undefined}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      {clinic && !canEdit ? <Notice>{t('clinics.readOnly')}</Notice> : null}

      {clinic ? (
        <>
          <form className={card} onSubmit={saveProfile}>
            <h2 className="text-lg font-semibold">{t('clinics.profileTitle')}</h2>
            <TextArea label={t('clinics.address')} rows={3} value={address} disabled={!canEdit} onChange={(event) => setAddress(event.target.value)} />
            <TextField label={t('clinics.email')} type="email" value={email} disabled={!canEdit} onChange={(event) => setEmail(event.target.value)} />
            <TextField label={t('clinics.phone')} value={phone} disabled={!canEdit} onChange={(event) => setPhone(event.target.value)} />
            <TextField label={`${t('clinics.specialities')} (${t('clinics.specialitiesHint')})`} value={specialities} disabled={!canEdit} onChange={(event) => setSpecialities(event.target.value)} />
            <TextField label={t('clinics.logoUrl')} type="url" value={logoUrl} disabled={!canEdit} onChange={(event) => setLogoUrl(event.target.value)} />
            <div className="space-y-2">
              <h3 className="font-medium">{t('clinics.timingsTitle')}</h3>
              <p className="text-sm text-muted">{t('clinics.timingsHint')}</p>
              <WindowEditor rows={timings} onChange={setTimings} withSlot={false} disabled={!canEdit} />
            </div>
            {canEdit ? <PrimaryButton type="submit">{t('clinics.saveProfile')}</PrimaryButton> : null}
          </form>

          {canEdit ? (
            <section className={card}>
              <h2 className="text-lg font-semibold">{t('clinics.shareTitle')}</h2>
              <p className="text-sm text-muted">{t('clinics.shareHint')}</p>
              <Checkbox
                label={t('clinics.shareLabel')}
                checked={sharePrescriptions}
                onChange={(event) => {
                  const next = event.target.checked;
                  setSharePrescriptions(next);
                  void saveShare(next);
                }}
              />
            </section>
          ) : null}

          {isManager || isAdmin ? <AccountRequests clinicId={clinicId} /> : null}

          {canEdit ? <ShareClinic clinicId={clinicId} /> : null}

          <form className={card} onSubmit={saveFee}>
            <h2 className="text-lg font-semibold">{t('clinics.feeTitle')}</h2>
            <p className="text-sm text-muted">{t('clinics.feeHint')}</p>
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
            <p className="text-sm text-muted">{t('clinics.availabilityHint')}</p>
            {!hasDoctor ? <Notice>{t('clinics.availabilityNeedsDoctor')}</Notice> : null}
            {hasDoctor && windows.length === 0 ? <p className="text-muted">{t('clinics.noWindows')}</p> : null}
            <WindowEditor rows={windows} onChange={setWindows} withSlot disabled={!canEditAvailability} />
            {canEditAvailability ? <PrimaryButton type="submit">{t('clinics.saveAvailability')}</PrimaryButton> : null}
          </form>

          {user.role !== 'STAFF' ? (
            <>
              <section className={card}>
                <h2 className="text-lg font-semibold">{t('clinics.formsLink')}</h2>
                <Button type="button" variant="outline" asChild>
                  <Link href={`/clinics/${clinicId}/forms`}>{t('clinics.formsLink')}</Link>
                </Button>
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
                      reportFormError(setError, caught);
                    }
                  }}
                >
                  <h2 className="text-lg font-semibold">{t('clinics.planTitle')}</h2>
                  <p className="text-sm text-muted">{t('clinics.planHint')}</p>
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
                  <p className="text-sm text-muted">{t('clinics.exportHint')}</p>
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
                        reportFormError(setError, caught);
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

function AccountRequests({ clinicId }: { clinicId: string }) {
  const [role, setRole] = useState<'DOCTOR' | 'STAFF'>('DOCTOR');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [requests, setRequests] = useState<{ id: string; name: string; role: string; approvalStatus: string; email: string | null; mobile: string | null }[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setRequests(await api(`/clinics/${clinicId}/account-requests`));
  }

  useEffect(() => {
    load().catch((caught) => reportFormError(setError, caught));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await api(`/clinics/${clinicId}/account-requests`, {
        method: 'POST',
        body: JSON.stringify({ role, name, email, mobile }),
      });
      setNotice(t('clinics.requestSent'));
      setName('');
      setEmail('');
      setMobile('');
      await load();
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{t('clinics.requestsTitle')}</h2>
      <p className="text-sm text-muted">{t('clinics.requestsHint')}</p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}
      <form className="grid gap-4 md:grid-cols-2" onSubmit={submit}>
        <SelectField label={t('users.role')} value={role} onChange={(event) => setRole(event.target.value as 'DOCTOR' | 'STAFF')}>
          <option value="DOCTOR">{t('roles.DOCTOR')}</option>
          <option value="STAFF">{t('roles.STAFF')}</option>
        </SelectField>
        <TextField label={t('common.name')} value={name} onChange={(event) => setName(event.target.value)} required />
        <TextField label={t('common.email')} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <TextField label={t('common.mobile')} value={mobile} onChange={(event) => setMobile(event.target.value)} />
        <div className="md:col-span-2">
          <PrimaryButton type="submit">{t('clinics.requestAccount')}</PrimaryButton>
        </div>
      </form>
      {requests.length === 0 ? (
        <p className="text-sm text-muted">{t('clinics.requestsEmpty')}</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {requests.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
              <span>
                {item.name} · {t(`roles.${item.role}` as 'roles.DOCTOR')}
              </span>
              <span className="text-muted">{t(`users.approval.${item.approvalStatus}`)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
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
      <p className="text-sm text-muted">{t('queue.embedHint')}</p>
      {booking ? <p className="break-all text-sm"><a className="text-brand-dark" href={booking}>{booking}</a></p> : null}
      {board ? <p className="break-all text-sm"><a className="text-brand-dark" href={board}>{t('queue.boardLink')}</a></p> : null}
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
