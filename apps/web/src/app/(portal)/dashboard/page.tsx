'use client';

import { useCallback, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { DateField, SelectField } from '@/components/ui/fields';
import { CountUp } from '@/components/ui/kit';
import { cn } from '@/lib/cn';
import { api, errorText } from '@/lib/api';
import { addDays, formatRupees, todayInIst } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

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

const card = 'space-y-3 rounded-control border border-line bg-paper p-5 shadow-card';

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
                <span key={index} className={cn('h-2 flex-1 rounded-pill', index < filled ? 'bg-brand' : 'bg-canvas')} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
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
      setError(errorText(caught));
    }
  }, [clinicId, from, to]);

  useEffect(() => {
    if (!user || (!isDoctor && !isPlatform)) return;
    api<Clinic[]>('/clinics')
      .then((list) => {
        setClinics(list);
        setClinicId((current) => current || list[0]?.id || '');
      })
      .catch((caught) => setError(errorText(caught)));
  }, [user, isDoctor, isPlatform]);

  useEffect(() => {
    if (clinicId) void loadReport();
  }, [clinicId, loadReport]);

  useEffect(() => {
    if (!isPlatform) return;
    api<PlatformReport>('/reports/platform')
      .then(setPlatform)
      .catch((caught) => setError(errorText(caught)));
  }, [isPlatform]);

  if (!user) return null;

  async function exportClinic() {
    setError('');
    try {
      downloadSheet(await api<Sheet>(`/reports/clinic/export?clinicId=${clinicId}&from=${from}&to=${to}`));
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function emailReport() {
    setError('');
    setMessage('');
    try {
      await api(`/reports/clinic/email?clinicId=${clinicId}&from=${from}&to=${to}`, { method: 'POST' });
      setMessage(t('dashboard.emailed'));
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function exportPlatform() {
    setError('');
    try {
      downloadSheet(await api<Sheet>('/reports/platform/export'));
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  const stats = report
    ? [
        [t('dashboard.visits'), String(report.visits)],
        [t('dashboard.revenue'), formatRupees(report.revenuePaise)],
        [t('dashboard.attended'), String(report.attended)],
        [t('dashboard.noShows'), String(report.noShows)],
        [t('dashboard.cancelled'), String(report.cancelled)],
        [t('dashboard.newPatients'), String(report.newPatients)],
        [t('dashboard.returning'), String(report.returningPatients)],
        [t('dashboard.inactive'), String(report.inactivePatients)],
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageTitle title={t('dashboard.welcome', { name: user.name })} intro={t(`dashboard.${user.role}`)} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}

      {platform ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t('dashboard.platformTitle')}</h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-sm text-muted">{t('dashboard.clinicsCount')}</dt><dd className="text-2xl font-semibold"><CountUp value={platform.clinics} /></dd></div>
            <div><dt className="text-sm text-muted">{t('dashboard.activeClinics')}</dt><dd className="text-2xl font-semibold"><CountUp value={platform.activeClinics} /></dd></div>
            <div><dt className="text-sm text-muted">{t('dashboard.doctors')}</dt><dd className="text-2xl font-semibold"><CountUp value={platform.doctors} /></dd></div>
            <div><dt className="text-sm text-muted">{t('dashboard.activeDoctors')}</dt><dd className="text-2xl font-semibold"><CountUp value={platform.activeDoctors} /></dd></div>
            <div><dt className="text-sm text-muted">{t('dashboard.activeUsers')}</dt><dd className="text-2xl font-semibold"><CountUp value={platform.activeUsers30d} /></dd></div>
          </dl>
          <PrimaryButton onClick={exportPlatform}>{t('dashboard.export')}</PrimaryButton>
        </section>
      ) : null}

      {isDoctor || isPlatform ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t('dashboard.reportTitle')}</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <SelectField label={t('billing.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)}>
              {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
            </SelectField>
            <DateField label={t('dashboard.from')} value={from} onChange={(event) => setFrom(event.target.value)} />
            <DateField label={t('dashboard.to')} value={to} onChange={(event) => setTo(event.target.value)} />
          </div>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="text-2xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          {report ? <VisitBars report={report} /> : null}
          <div className="flex flex-wrap gap-2">
            <PrimaryButton onClick={exportClinic} disabled={!clinicId}>{t('dashboard.export')}</PrimaryButton>
            <Button type="button" variant="outline" onClick={emailReport} disabled={!clinicId}>
              {t('dashboard.email')}
            </Button>
          </div>
        </section>
      ) : user.role !== 'PATIENT' ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t('dashboard.clinics')}</h2>
          {(user.clinics ?? []).length === 0 ? <p className="text-[var(--muted)]">{t('dashboard.noClinics')}</p> : (
            <ul className="space-y-2">
              {(user.clinics ?? []).map((clinic) => <li key={clinic.id} className="rounded-lg bg-[var(--bg)] px-3 py-2">{clinic.name}</li>)}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
