'use client';

import { Building2, Clock3, Stethoscope, Video } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { api, errorText } from '@/lib/api';
import { cn } from '@/lib/cn';
import { dateInIst, formatDateTime, formatTime, todayInIst } from '@/lib/datetime';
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

type ClinicAppointment = {
  id: string;
  clinicId: string;
  clinicName: string;
  startsAt: string;
  status: 'BOOKED' | 'CANCELLED' | 'NO_SHOW';
  visitId?: string | null;
  patient: { id: string; name: string };
  record?: { id: string | null; kind: string; name: string } | null;
};

const POLL_MS = 4000;

export default function ConsultWaitingPage() {
  const { user } = useSession();
  const clinicListId = useId();
  const [clinics, setClinics] = useState<ClinicChoice[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [clinicToday, setClinicToday] = useState<ClinicAppointment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.role !== 'DOCTOR') return;
    api<ClinicChoice[]>('/clinics')
      .then((list) => {
        setClinics(list);
        setClinicId((current) => current || list[0]?.id || '');
      })
      .catch((caught) => setError(errorText(caught)));
  }, [user?.role]);

  const load = useCallback(async () => {
    const ids = clinicId ? [clinicId] : clinics.map((clinic) => clinic.id);
    if (ids.length === 0) return;
    const today = todayInIst();
    try {
      const [groups, schedules] = await Promise.all([
        Promise.all(ids.map((id) => api<Waiting[]>(`/consultations/waiting?clinicId=${id}`))),
        Promise.all(
          ids.map((id) => {
            const query = new URLSearchParams({ clinicId: id, from: today, to: today, status: 'BOOKED' });
            return api<ClinicAppointment[]>(`/appointments?${query.toString()}`);
          }),
        ),
      ]);
      setWaiting(groups.flat());
      setClinicToday(
        schedules
          .flat()
          .filter((row) => row.status === 'BOOKED' && dateInIst(row.startsAt) === today && row.record?.id)
          .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()),
      );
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

  const selectedClinic = useMemo(
    () => (clinicId ? clinics.find((clinic) => clinic.id === clinicId) : null),
    [clinicId, clinics],
  );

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

  async function startClinicVisit(appointment: ClinicAppointment) {
    if (!appointment.record?.id) return;
    if (appointment.visitId) {
      window.location.href = `/visits/${appointment.visitId}`;
      return;
    }
    setBusy(true);
    setError('');
    try {
      const visit = await api<{ id: string }>(`/records/${appointment.record.id}/visits`, {
        method: 'POST',
        body: JSON.stringify({
          clinicId: appointment.clinicId,
          appointmentId: appointment.id,
          chiefComplaint: t('consult.clinicComplaintDefault'),
        }),
      });
      window.location.href = `/visits/${visit.id}`;
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('consult.title')} intro={t('consult.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--paper)] shadow-[var(--shadow)]">
        <div className="border-b border-[var(--line)] bg-[linear-gradient(135deg,var(--brand-soft),transparent_55%)] px-4 py-4 sm:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--paper)] text-[var(--brand)] shadow-sm ring-1 ring-[var(--line)]">
              <Building2 className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[var(--ink)]">{t('consult.clinic')}</p>
              <p className="truncate text-sm text-[var(--muted)]">
                {selectedClinic ? selectedClinic.name : t('consult.allClinics')}
              </p>
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="inline-flex min-h-8 items-center rounded-full bg-[var(--paper)] px-3 text-xs font-medium text-[var(--brand-dark)] ring-1 ring-[var(--line)]">
                {t('consult.clinicCount', { count: clinicToday.length })}
              </span>
              <span className="inline-flex min-h-8 items-center rounded-full bg-[var(--paper)] px-3 text-xs font-medium text-[var(--brand-dark)] ring-1 ring-[var(--line)]">
                {t('consult.waitingCount', { count: waiting.length })}
              </span>
            </div>
          </div>
        </div>

        <div className="px-4 py-4 sm:px-5">
          <div
            id={clinicListId}
            role="radiogroup"
            aria-label={t('consult.clinic')}
            className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <ClinicChip
              selected={!clinicId}
              label={t('consult.allClinics')}
              onSelect={() => setClinicId('')}
            />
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
      </section>

      <section className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 shadow-[var(--shadow)] sm:p-5">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]">
              <Stethoscope className="h-4 w-4" aria-hidden />
            </span>
            <h2 className="text-lg font-semibold">{t('consult.clinicToday')}</h2>
          </div>
          <span className="text-sm text-[var(--muted)]">{t('consult.clinicCount', { count: clinicToday.length })}</span>
        </header>
        {clinicToday.length === 0 ? (
          <p className="rounded-xl bg-[var(--bg)] px-4 py-6 text-sm text-[var(--muted)]">{t('consult.clinicEmpty')}</p>
        ) : (
          <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)]">
            {clinicToday.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 bg-[var(--paper)] px-4 py-3.5">
                <div className="min-w-0">
                  <p className="font-medium">{row.record?.name ?? row.patient.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Clock3 className="h-3.5 w-3.5" aria-hidden />
                      {formatTime(row.startsAt)}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{row.clinicName}</span>
                  </p>
                </div>
                <div className="flex gap-2">
                  {row.visitId ? (
                    <Button asChild variant="secondary">
                      <Link href={`/visits/${row.visitId}`}>{t('consult.openVisit')}</Link>
                    </Button>
                  ) : (
                    <PrimaryButton disabled={busy} onClick={() => startClinicVisit(row)}>
                      {t('consult.startClinicVisit')}
                    </PrimaryButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 shadow-[var(--shadow)] sm:p-5">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--info-soft)] text-[var(--info)]">
              <Video className="h-4 w-4" aria-hidden />
            </span>
            <h2 className="text-lg font-semibold">{t('consult.waiting')}</h2>
          </div>
          <span className="text-sm text-[var(--muted)]">{t('consult.waitingCount', { count: waiting.length })}</span>
        </header>
        {waiting.length === 0 ? (
          <p className="rounded-xl bg-[var(--bg)] px-4 py-6 text-sm text-[var(--muted)]">{t('consult.empty')}</p>
        ) : (
          <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)]">
            {waiting.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 bg-[var(--paper)] px-4 py-3.5">
                <div className="min-w-0">
                  <p className="font-medium">{row.recordName ?? row.patientName}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Clock3 className="h-3.5 w-3.5" aria-hidden />
                      {formatDateTime(row.appointmentStartsAt)}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{row.clinicName}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <PrimaryButton disabled={busy} onClick={() => admit(row.id)}>{t('consult.admit')}</PrimaryButton>
                  <Button asChild variant="outline">
                    <Link href={`/consult/${row.id}`}>{t('consult.join')}</Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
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
      className={cn(
        'shrink-0 rounded-full px-4 motion-safe:hover:translate-y-0',
        selected && 'shadow-sm',
      )}
    >
      {label}
    </Button>
  );
}
