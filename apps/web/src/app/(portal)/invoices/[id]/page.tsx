'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { formatDateTime, formatRupees } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { cardClass } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';

type Payment = { id: string; mode: string; amountPaise: number; reference: string | null; receivedAt: string; receivedByName: string };
type Invoice = {
  id: string;
  clinicName: string;
  patientName: string;
  recordName: string | null;
  feePaise: number;
  paidPaise: number;
  duePaise: number;
  status: 'OPEN' | 'PARTIAL' | 'PAID';
  hasReceipt: boolean;
  payments: Payment[];
};

export default function InvoicePage() {
  const { user } = useSession();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [mode, setMode] = useState<'CASH' | 'CARD' | 'UPI'>('CASH');
  const [rupees, setRupees] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const loaded = await api<Invoice>(`/invoices/${id}`);
      setInvoice(loaded);
      setRupees((loaded.duePaise / 100).toFixed(2));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user) return null;
  const canCollect = user.role === 'DOCTOR' || (user.role === 'STAFF' && user.permissions.includes('BILLING'));

  async function record(event: FormEvent) {
    event.preventDefault();
    if (!invoice) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api<Invoice>(`/invoices/${invoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ mode, amountPaise: Math.round(Number(rupees) * 100), reference: reference || undefined }),
      });
      setInvoice(updated);
      setRupees((updated.duePaise / 100).toFixed(2));
      setReference('');
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function payOnline() {
    if (!invoice) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api<Invoice>(`/invoices/${invoice.id}/pay-online`, { method: 'POST', body: JSON.stringify({}) });
      setInvoice(updated);
      setRupees((updated.duePaise / 100).toFixed(2));
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!invoice) return;
    setError('');
    try {
      const signed = await api<{ url: string }>(`/invoices/${invoice.id}/receipt`);
      window.location.assign(signed.url);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title={t('billing.invoice')}
        intro={invoice ? `${invoice.recordName ?? invoice.patientName} · ${invoice.clinicName}` : undefined}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {invoice ? (
        <section className={cardClass}>
          <p>{t('billing.feeLine', { amount: formatRupees(invoice.feePaise) })}</p>
          <p>{t('billing.paidLine', { amount: formatRupees(invoice.paidPaise) })}</p>
          <p className="font-medium">{t('billing.due', { amount: formatRupees(invoice.duePaise) })} · {t(`billing.status.${invoice.status}`)}</p>
          <ul className="divide-y divide-line text-sm">
            {invoice.payments.map((payment) => (
              <li key={payment.id} className="py-2">
                {t(`billing.mode.${payment.mode}`)} · {formatRupees(payment.amountPaise)}
                {payment.reference ? ` · ${payment.reference}` : ''} · {formatDateTime(payment.receivedAt)}
              </li>
            ))}
          </ul>
          {invoice.hasReceipt ? (
            <Button type="button" variant="secondary" onClick={download}>
              {t('billing.receipt')}
            </Button>
          ) : null}
          {user.role === 'PATIENT' && invoice.duePaise > 0 ? (
            <PrimaryButton disabled={busy} onClick={payOnline}>{t('billing.payOnline')}</PrimaryButton>
          ) : null}
          {canCollect && invoice.duePaise > 0 ? (
            <form className="grid gap-3 md:grid-cols-2" onSubmit={record}>
              <SelectField label={t('billing.modeLabel')} value={mode} onChange={(event) => setMode(event.target.value as 'CASH' | 'CARD' | 'UPI')}>
                <option value="CASH">{t('billing.mode.CASH')}</option>
                <option value="CARD">{t('billing.mode.CARD')}</option>
                <option value="UPI">{t('billing.mode.UPI')}</option>
              </SelectField>
              <TextField label={t('billing.amount')} inputMode="decimal" value={rupees} onChange={(event) => setRupees(event.target.value)} required />
              <TextField label={t('billing.reference')} value={reference} onChange={(event) => setReference(event.target.value)} />
              <div className="flex items-end">
                <PrimaryButton type="submit" disabled={busy}>{t('billing.record')}</PrimaryButton>
              </div>
            </form>
          ) : null}
        </section>
      ) : null}
      <Link href="/invoices" className="inline-flex min-h-11 items-center text-sm text-brand-dark">{t('billing.back')}</Link>
    </div>
  );
}
