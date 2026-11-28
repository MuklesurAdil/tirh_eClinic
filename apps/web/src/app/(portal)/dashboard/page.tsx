'use client';

import {
  Building2,
  Calendar,
  ClipboardList,
  FileText,
  IndianRupee,
  Mail,
  UserRound,
  Users,
  Video,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/fields';
import { CountUp } from '@/components/ui/kit';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { addDays, dateInIst, formatRupees, todayInIst } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { cardClass as card, panelClass } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';

type Clinic = { id: string; name: string };
type ClinicReport = {
  visits: number;
  revenuePaise: number;
  attended: number;
  noShows: number;
  cancelled: number;
  newPatients: number;
  returningPatients: number;
  inactivePatients: number;
};
type PlatformReport = {
  clinics: number;
  activeClinics: number;
  doctors: number;
  activeDoctors: number;
  activeUsers30d: number;
  usersByRole: Record<string, number>;
};
type Sheet = { fileName: string; contentType: string; base64: string };
type DayAppointment = { id: string; startsAt: string; status: string };
type WaitingRow = { id: string };


function VisitBars({ report }: { report: ClinicReport }) {
  const rows = [
    [t('dashboard.visits'), report.visits],
    [t('dashboard.attended'), report.attended],
    [t('dashboard.noShows'), report.noShows],
    [t('dashboard.cancelled'), report.cancelled],
  ] as const;
  const max = Math.max(1, ...rows.map((row) => row[1]));
  return (
    <div className="space-y-3">
      {rows.map(([label, value]) => {
        const filled = Math.round((value / max) * 12);
        return (
          <div key={label}>
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>{label}</span>
              <CountUp value={value} />
            </div>
            <div className="flex gap-1">
              {Array.from({ length: 12 }, (_, index) => (
                <span
                  key={index}
                  className={cn('h-2 flex-1 rounded-full', index < filled ? 'bg-brand' : 'bg-canvas')}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StatTile({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: React.ReactNode;
  tone?: 'default' | 'brand' | 'warning' | 'danger' | 'info';
}) {
  const tones = {
    default: 'bg-canvas',
    brand: 'bg-brand-soft',
    warning: 'bg-warning-soft',
    danger: 'bg-danger-soft',
    info: 'bg-info-soft',
  };
  return (
    <div className={cn('rounded-xl px-4 py-3', tones[tone])}>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function ClinicChip({
  selected,
  label,
  onSelect,
}: {
  selected: boolean;
  label: string;
  onSelect: () => void;
}) {
  return (
    <Button
      type="button"
      role="radio"
      aria-checked={selected}
      variant={selected ? 'primary' : 'outline'}
      size="sm"
      onClick={onSelect}
      title={label}
      className={cn(
        'h-auto max-w-full whitespace-normal rounded-full px-4 py-2 text-left leading-snug motion-safe:hover:translate-y-0',
        selected && 'shadow-sm',
      )}
    >
      <span className="line-clamp-2 break-words">{label}</span>
    </Button>
  );
}

function downloadSheet(file: Sheet) {
  const bytes = Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export default function DashboardPage() {
  const { user } = useSession();
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [from, setFrom] = useState(addDays(todayInIst(), -30));
  const [to, setTo] = useState(todayInIst());
  const [report, setReport] = useState<ClinicReport | null>(null);
  const [platform, setPlatform] = useState<PlatformReport | null>(null);
  const [todayBooked, setTodayBooked] = useState(0);
  const [todayWaiting, setTodayWaiting] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const isPlatform = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const isDoctor = user?.role === 'DOCTOR';

  const loadReport = useCallback(async () => {
    if (!clinicId) return;
    setError('');
    try {
      setReport(await api<ClinicReport>(`/reports/clinic?clinicId=${clinicId}&from=${from}&to=${to}`));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }, [clinicId, from, to]);

  const loadToday = useCallback(async () => {
    if (!isDoctor || !clinicId) {
      setTodayBooked(0);
      setTodayWaiting(0);
      return;
    }
    const today = todayInIst();
    try {
      const [appointments, waiting] = await Promise.all([
        api<DayAppointment[]>(`/appointments?${new URLSearchParams({ clinicId, from: today, to: today, status: 'BOOKED' })}`),
        api<WaitingRow[]>(`/consultations/waiting?clinicId=${clinicId}`),
      ]);
      setTodayBooked(appointments.filter((row) => dateInIst(row.startsAt) === today).length);
      setTodayWaiting(waiting.length);
    } catch {
      setTodayBooked(0);
      setTodayWaiting(0);
    }
  }, [clinicId, isDoctor]);

  useEffect(() => {
    if (!user || (!isDoctor && !isPlatform)) return;
    api<Clinic[]>('/clinics')
      .then((list) => {
        setClinics(list);
        setClinicId((current) => current || list[0]?.id || '');
      })
      .catch((caught) => reportFormError(setError, caught));
  }, [user, isDoctor, isPlatform]);

  useEffect(() => {
    if (clinicId) void loadReport();
  }, [clinicId, loadReport]);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  useEffect(() => {
    if (!isPlatform) return;
    api<PlatformReport>('/reports/platform')
      .then(setPlatform)
      .catch((caught) => reportFormError(setError, caught));
  }, [isPlatform]);

  const selectedClinic = useMemo(
    () => clinics.find((clinic) => clinic.id === clinicId) ?? null,
    [clinicId, clinics],
  );

  if (!user) return null;

  async function exportClinic() {
    setError('');
    try {
      downloadSheet(await api<Sheet>(`/reports/clinic/export?clinicId=${clinicId}&from=${from}&to=${to}`));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function emailReport() {
    setError('');
    setMessage('');
    try {
      await api(`/reports/clinic/email?clinicId=${clinicId}&from=${from}&to=${to}`, { method: 'POST' });
      setMessage(t('dashboard.emailed'));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function exportPlatform() {
    setError('');
    try {
      downloadSheet(await api<Sheet>('/reports/platform/export'));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  const quickLinks = [
    { href: '/consult', label: t('dashboard.openConsult'), icon: Video },
    { href: '/appointments', label: t('dashboard.openAppointments'), icon: Calendar },
    { href: '/queue', label: t('dashboard.openQueue'), icon: ClipboardList },
    { href: '/records', label: t('dashboard.openRecords'), icon: FileText },
  ] as const;

  return (
    <div className="min-w-0 max-w-full space-y-6 overflow-x-hidden">
      {isDoctor ? (
        <section className={panelClass}>
          <div className="bg-gradient-to-br from-brand-soft to-transparent px-5 py-6 sm:px-6">
            <p className="text-sm font-medium text-brand-dark">{t('roles.DOCTOR')}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {t('dashboard.welcome', { name: user.name })}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">{t('dashboard.DOCTOR')}</p>
          </div>
          <div className="grid gap-3 border-t border-line p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
            {quickLinks.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className="group flex min-h-14 items-center gap-3 rounded-xl border border-line bg-canvas px-4 py-3 transition hover:border-brand hover:bg-brand-soft"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-paper text-brand ring-1 ring-line group-hover:ring-brand">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="font-medium text-ink">{link.label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : (
        <PageTitle
          title={t('dashboard.welcome', { name: user.name })}
          intro={t(`dashboard.${user.isClinicManager ? 'CLINIC_MANAGER' : user.role}`)}
        />
      )}

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}

      {platform ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t('dashboard.platformTitle')}</h2>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile label={t('dashboard.clinicsCount')} value={<CountUp value={platform.clinics} />} />
            <StatTile label={t('dashboard.activeClinics')} value={<CountUp value={platform.activeClinics} />} tone="brand" />
            <StatTile label={t('dashboard.doctors')} value={<CountUp value={platform.doctors} />} />
            <StatTile label={t('dashboard.activeDoctors')} value={<CountUp value={platform.activeDoctors} />} tone="info" />
            <StatTile label={t('dashboard.activeUsers')} value={<CountUp value={platform.activeUsers30d} />} />
          </dl>
          <PrimaryButton onClick={exportPlatform}>{t('dashboard.export')}</PrimaryButton>
        </section>
      ) : null}

      {isDoctor || isPlatform ? (
        <section className="space-y-5">
          <div className={cn(panelClass, 'min-w-0 max-w-full')}>
            <div className="border-b border-line bg-gradient-to-br from-brand-soft to-transparent px-4 py-4 sm:px-5">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-paper text-brand shadow-sm ring-1 ring-line">
                  <Building2 className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{t('dashboard.chooseClinic')}</p>
                  <p className="break-words text-sm text-muted">
                    {selectedClinic?.name ?? t('dashboard.noClinics')}
                  </p>
                </div>
              </div>
            </div>
            <div className="min-w-0 px-4 py-4 sm:px-5">
              <div
                role="radiogroup"
                aria-label={t('dashboard.chooseClinic')}
                className="flex max-w-full flex-wrap gap-2"
              >
                {clinics.map((clinic) => (
                  <ClinicChip
                    key={clinic.id}
                    selected={clinicId === clinic.id}
                    label={clinic.name}
                    onSelect={() => setClinicId(clinic.id)}
                  />
                ))}
              </div>
            </div>
          </div>

          {isDoctor ? (
            <dl className="grid gap-3 sm:grid-cols-2">
              <StatTile
                label={t('dashboard.todayBooked')}
                value={<CountUp value={todayBooked} />}
                tone="brand"
              />
              <StatTile
                label={t('dashboard.todayWaiting')}
                value={<CountUp value={todayWaiting} />}
                tone="info"
              />
            </dl>
          ) : null}

          <section className={card}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{t('dashboard.reportTitle')}</h2>
                <p className="text-sm text-muted">{t('dashboard.period')}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <PrimaryButton onClick={exportClinic} disabled={!clinicId}>{t('dashboard.export')}</PrimaryButton>
                <Button type="button" variant="outline" onClick={emailReport} disabled={!clinicId} leftIcon={Mail}>
                  {t('dashboard.email')}
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <DateField label={t('dashboard.from')} value={from} onChange={(event) => setFrom(event.target.value)} />
              <DateField label={t('dashboard.to')} value={to} onChange={(event) => setTo(event.target.value)} />
            </div>

            {report ? (
              <>
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <StatTile label={t('dashboard.visits')} value={<CountUp value={report.visits} />} tone="brand" />
                  <StatTile
                    label={t('dashboard.revenue')}
                    value={
                      <span className="inline-flex items-center gap-1">
                        <IndianRupee className="h-5 w-5 text-brand" aria-hidden />
                        {formatRupees(report.revenuePaise).replace(/^₹\s?/, '')}
                      </span>
                    }
                  />
                  <StatTile label={t('dashboard.attended')} value={<CountUp value={report.attended} />} tone="info" />
                  <StatTile label={t('dashboard.noShows')} value={<CountUp value={report.noShows} />} tone="warning" />
                </dl>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-line bg-canvas p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <Users className="h-4 w-4 text-brand" aria-hidden />
                      <h3 className="font-medium">{t('dashboard.attendance')}</h3>
                    </div>
                    <VisitBars report={report} />
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <UserRound className="h-4 w-4 text-brand" aria-hidden />
                      <h3 className="font-medium">{t('dashboard.patients')}</h3>
                    </div>
                    <dl className="grid gap-3 sm:grid-cols-3">
                      <StatTile label={t('dashboard.newPatients')} value={<CountUp value={report.newPatients} />} />
                      <StatTile label={t('dashboard.returning')} value={<CountUp value={report.returningPatients} />} />
                      <StatTile label={t('dashboard.inactive')} value={<CountUp value={report.inactivePatients} />} tone="danger" />
                    </dl>
                    <dl className="mt-3">
                      <StatTile label={t('dashboard.cancelled')} value={<CountUp value={report.cancelled} />} />
                    </dl>
                  </div>
                </div>
              </>
            ) : null}
          </section>
        </section>
      ) : user.role !== 'PATIENT' ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t('dashboard.clinics')}</h2>
          {(user.clinics ?? []).length === 0 ? (
            <p className="text-muted">{t('dashboard.noClinics')}</p>
          ) : (
            <ul className="space-y-2">
              {(user.clinics ?? []).map((clinic) => (
                <li key={clinic.id} className="rounded-xl bg-canvas px-4 py-3 font-medium">{clinic.name}</li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
