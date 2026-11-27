'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { DateField, SelectField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { formatDateTime, formatRupees, todayInIst } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type Clinic = { id: string; name: string };
type Invoice = {
  id: string;
  clinicName: string;
  appointmentId: string;
  appointmentStartsAt: string;
  recordName: string | null;
  patientName: string;
  feePaise: number;
  paidPaise: number;
  duePaise: number;
  status: 'OPEN' | 'PARTIAL' | 'PAID';
};
type Appointment = { id: string; startsAt: string; status: string; clinicName: string; patient: { name: string }; record?: { name: string } | null };
type Summary = { totalPaise: number; count: number; byMode: Record<string, number> };

const card = 'space-y-3 rounded-2xl border border-[var(--line)] bg-white p-5';

export default function InvoicesPage() {
  const { user } = useSession();
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [date, setDate] = useState(todayInIst());
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isPatient = user?.role === 'PATIENT';
  const canCollect = user?.role === 'DOCTOR' || (user?.role === 'STAFF' && user.permissions.includes('BILLING'));

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const query = !isPatient && clinicId ? `?clinicId=${clinicId}` : '';
      setInvoices(await api<Invoice[]>(`/invoices${query}`));
      if (!isPatient && clinicId) {
        const [rows, collected] = await Promise.all([
          api<Appointment[]>(`/appointments?clinicId=${clinicId}&from=${date}&to=${date}&status=BOOKED`),
          api<Summary>(`/billing/collections?clinicId=${clinicId}&date=${date}`),
        ]);
        setAppointments(rows);
        setSummary(collected);
      }
    } catch (caught) {
      setError(errorText(caught));
    }
  }, [user, isPatient, clinicId, date]);

  useEffect(() => {
    if (!user || isPatient) return;
    api<Clinic[]>('/clinics')
      .then((list) => {
        setClinics(list);
        setClinicId((current) => current || list[0]?.id || '');
      })
      .catch((caught) => setError(errorText(caught)));
  }, [user, isPatient]);

  useEffect(() => {
    if (!user) return;
    if (!isPatient && !clinicId) return;
    void load();
  }, [user, isPatient, clinicId, load]);

  if (!user) return null;
  if (user.role === 'STAFF' && !user.permissions.includes('BILLING')) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('billing.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  const invoiced = new Set(invoices.map((invoice) => invoice.appointmentId));
  const openAppointments = appointments.filter((appointment) => !invoiced.has(appointment.id));

  async function createInvoice(appointmentId: string) {
    setBusy(true);
    setError('');
    try {
      const created = await api<Invoice>('/invoices', { method: 'POST', body: JSON.stringify({ appointmentId }) });
      window.location.href = `/invoices/${created.id}`;
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={isPatient ? t('billing.yours') : t('billing.title')} intro={isPatient ? t('billing.patientIntro') : t('billing.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {!isPatient ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SelectField label={t('billing.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)}>
            {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
          </SelectField>
          <DateField label={t('billing.date')} value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
      ) : null}

      {summary ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t('billing.collections')}</h2>
          <p>{t('billing.collected', { amount: formatRupees(summary.totalPaise), count: summary.count })}</p>
          <p className="text-sm text-[var(--muted)]">
            {t('billing.byMode', {
              cash: formatRupees(summary.byMode.CASH ?? 0),
              card: formatRupees(summary.byMode.CARD ?? 0),
              upi: formatRupees(summary.byMode.UPI ?? 0),
              online: formatRupees(summary.byMode.ONLINE ?? 0),
            })}
          </p>
        </section>
      ) : null}

      {canCollect ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t('billing.toInvoice')}</h2>
          {appointments.length === 0 ? <p className="text-[var(--muted)]">{t('billing.noAppointments')}</p> : null}
          {appointments.length > 0 && openAppointments.length === 0 ? <p className="text-[var(--muted)]">{t('billing.noneToInvoice')}</p> : null}
          <ul className="divide-y divide-[var(--line)]">
            {openAppointments.map((appointment) => (
              <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{appointment.record?.name ?? appointment.patient.name}</p>
                  <p className="text-sm text-[var(--muted)]">{formatDateTime(appointment.startsAt)}</p>
                </div>
                <PrimaryButton disabled={busy} onClick={() => createInvoice(appointment.id)}>{t('billing.create')}</PrimaryButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('billing.list')}</h2>
        {invoices.length === 0 ? <p className="text-[var(--muted)]">{t('billing.empty')}</p> : null}
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {invoices.map((invoice) => (
            <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div>
                <p className="font-medium">{invoice.recordName ?? invoice.patientName}</p>
                <p className="text-sm text-[var(--muted)]">
                  {invoice.clinicName} · {formatDateTime(invoice.appointmentStartsAt)} · {t(`billing.status.${invoice.status}`)}
                </p>
              </div>
              <div className="text-right">
                <p>{formatRupees(invoice.feePaise)}</p>
                <p className="text-sm text-[var(--muted)]">{t('billing.due', { amount: formatRupees(invoice.duePaise) })}</p>
                <Link href={`/invoices/${invoice.id}`} className="text-sm font-medium text-[var(--brand-dark)]">{t('billing.open')}</Link>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
