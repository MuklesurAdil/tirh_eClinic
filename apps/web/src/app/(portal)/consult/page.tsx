'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { SelectField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type Waiting = {
  id: string;
  clinicName: string;
  patientName: string;
  recordName: string | null;
  appointmentStartsAt: string;
  waitingJoinedAt: string | null;
};

type ClinicChoice = { id: string; name: string };

const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';
const POLL_MS = 4000;

export default function ConsultWaitingPage() {
  const { user } = useSession();
  const [clinics, setClinics] = useState<ClinicChoice[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.role !== 'DOCTOR') return;
    api<ClinicChoice[]>('/clinics')
      .then(setClinics)
      .catch((caught) => setError(errorText(caught)));
  }, [user?.role]);

  const load = useCallback(async () => {
    const ids = clinicId ? [clinicId] : clinics.map((clinic) => clinic.id);
    if (ids.length === 0) return;
    try {
      const groups = await Promise.all(ids.map((id) => api<Waiting[]>(`/consultations/waiting?clinicId=${id}`)));
      setWaiting(groups.flat());
    } catch (caught) {
      setError(errorText(caught));
    }
  }, [clinicId, clinics]);

  useEffect(() => {
    if (user?.role !== 'DOCTOR' || clinics.length === 0) return;
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [user?.role, clinics, load]);

  if (!user) return null;
  if (user.role !== 'DOCTOR') {
    return (
      <div className="space-y-4">
        <PageTitle title={t('consult.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  async function admit(id: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/consultations/${id}/admit`, { method: 'POST' });
      window.location.href = `/consult/${id}`;
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('consult.title')} intro={t('consult.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <SelectField label={t('consult.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)}>
        <option value="">{t('consult.allClinics')}</option>
        {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
      </SelectField>
      <section className={card}>
        <h2 className="text-lg font-semibold">{t('consult.waiting')}</h2>
        {waiting.length === 0 ? <p className="text-[var(--muted)]">{t('consult.empty')}</p> : null}
        <ul className="divide-y divide-[var(--line)]">
          {waiting.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium">{row.recordName ?? row.patientName}</p>
                <p className="text-sm text-[var(--muted)]">{row.clinicName}</p>
                <p className="text-sm text-[var(--muted)]">{t('consult.startsAt', { time: formatDateTime(row.appointmentStartsAt) })}</p>
              </div>
              <div className="flex gap-2">
                <PrimaryButton disabled={busy} onClick={() => admit(row.id)}>{t('consult.admit')}</PrimaryButton>
                <Link href={`/consult/${row.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-[var(--line)] px-4 text-sm">
                  {t('consult.join')}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
