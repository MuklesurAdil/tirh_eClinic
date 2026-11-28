'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { cardClass } from '@/components/ui/surface';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { reportFormError } from '@/lib/toast';

type Prescription = {
  id: string;
  clinicName: string;
  doctorName: string;
  doctorRegistrationNumber: string | null;
  patientName: string;
  status: 'DRAFT' | 'ISSUED';
  notes?: string | null;
  items: { medicineName: string; potency: string | null; dosage: string; frequency: string | null; duration: string | null; instructions: string | null }[];
  issuedAt: string | null;
  hasPdf: boolean;
  visitId: string;
  recordId: string;
};

export default function PrescriptionPage() {
  const { user } = useSession();
  const params = useParams<{ id: string }>();
  const [rx, setRx] = useState<Prescription | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    api<Prescription>(`/prescriptions/${params.id}`)
      .then(setRx)
      .catch((caught) => reportFormError(setError, caught));
  }, [params.id, user]);

  if (!user) return null;

  async function download() {
    setError('');
    try {
      const signed = await api<{ url: string }>(`/prescriptions/${params.id}/download`);
      window.location.assign(signed.url);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  return (
    <div className="space-y-6">
      <Link href={rx ? `/records/${rx.recordId}` : '/records'} className="text-sm font-medium text-brand-dark">{t('records.back')}</Link>
      <PageTitle title={t('rx.title')} intro={rx ? t('rx.patientView', { clinic: rx.clinicName }) : undefined} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {rx ? (
        <section className={cardClass}>
          <p className="font-medium">{rx.patientName}</p>
          <p className="text-sm text-muted">
            {t('rx.doctor', { name: rx.doctorName })}
            {rx.doctorRegistrationNumber ? ` · ${t('rx.regNo', { number: rx.doctorRegistrationNumber })}` : ''}
          </p>
          {rx.issuedAt ? <p className="text-sm text-muted">{t('rx.issuedOn', { date: formatDateTime(rx.issuedAt) })}</p> : null}
          <ul className="list-disc space-y-2 pl-5">
            {rx.items.map((item, index) => (
              <li key={index}>
                <span className="font-medium">{[item.medicineName, item.potency].filter(Boolean).join(' ')}</span>
                <span className="block text-sm text-muted">
                  {[item.dosage, item.frequency, item.duration].filter(Boolean).join(' · ')}
                  {item.instructions ? ` — ${item.instructions}` : ''}
                </span>
              </li>
            ))}
          </ul>
          {rx.notes ? <p className="text-sm">{rx.notes}</p> : null}
          {rx.hasPdf ? <PrimaryButton onClick={download}>{t('rx.download')}</PrimaryButton> : null}
          {user.role === 'DOCTOR' && rx.visitId ? (
            <Link href={`/visits/${rx.visitId}`} className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm">
              {t('visits.back')}
            </Link>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
