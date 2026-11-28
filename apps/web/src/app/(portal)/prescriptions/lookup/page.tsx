'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { listClass, cardClass } from '@/components/ui/surface';
import { cn } from '@/lib/cn';
import { reportFormError } from '@/lib/toast';

type LookupRow = {
  id: string;
  clinicName: string;
  doctorName: string;
  patientName: string;
  issuedAt: string | null;
  hasPdf: boolean;
};

export default function PrescriptionLookupPage() {
  const { user } = useSession();
  const [mobile, setMobile] = useState('');
  const [rows, setRows] = useState<LookupRow[]>([]);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);

  if (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN')) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('rx.lookupTitle')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSearched(true);
    try {
      setRows(await api<LookupRow[]>('/prescriptions/lookup', { method: 'POST', body: JSON.stringify({ mobile }) }));
    } catch (caught) {
      reportFormError(setError, caught);
      setRows([]);
    }
  }

  async function download(id: string) {
    try {
      const result = await api<{ url: string; fileName: string }>(`/prescriptions/${id}/download`);
      window.open(result.url, '_blank', 'noopener,noreferrer');
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('rx.lookupTitle')} intro={t('rx.lookupIntro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <form className={cn(cardClass, 'flex max-w-xl flex-col gap-4 sm:flex-row sm:items-end')} onSubmit={onSubmit}>
        <div className="flex-1">
          <TextField label={t('rx.lookupMobile')} value={mobile} onChange={(event) => setMobile(event.target.value)} required />
        </div>
        <PrimaryButton type="submit">{t('rx.lookupButton')}</PrimaryButton>
      </form>
      {searched && rows.length === 0 ? <p className="text-muted">{t('rx.lookupEmpty')}</p> : null}
      {rows.length > 0 ? (
        <ul className={listClass}>
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div>
                <p className="font-medium">{row.patientName}</p>
                <p className="text-sm text-muted">
                  {row.clinicName} · {t('rx.doctor', { name: row.doctorName })}
                  {row.issuedAt ? ` · ${formatDateTime(row.issuedAt)}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" asChild>
                  <Link href={`/prescriptions/${row.id}`}>{t('rx.open')}</Link>
                </Button>
                {row.hasPdf ? (
                  <Button type="button" variant="secondary" onClick={() => download(row.id)}>
                    {t('rx.download')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
