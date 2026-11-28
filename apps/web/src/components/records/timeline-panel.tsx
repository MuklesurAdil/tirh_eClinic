'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Notice } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import type { Allergy, Attachment, TimelineEvent, Visit, Vital } from '@/lib/records';
import { summarise } from './vitals-panel';
import { cn } from '@/lib/cn';
import { cardClass } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';

type PrescriptionEvent = { visitId: string; doctorName: string; medicines: string[] };

type Page = { events: TimelineEvent[]; nextBefore: string | null };

export function TimelinePanel({ recordId, canOpenVisits }: { recordId: string; canOpenVisits: boolean }) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (before?: string) => {
      try {
        const query = new URLSearchParams({ limit: '25' });
        if (before) query.set('before', before);
        const page = await api<Page>(`/records/${recordId}/timeline?${query.toString()}`);
        setEvents((current) => (before ? [...current, ...page.events] : page.events));
        setNext(page.nextBefore);
      } catch (caught) {
        reportFormError(setError, caught);
      } finally {
        setLoaded(true);
      }
    },
    [recordId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="space-y-4">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {loaded && events.length === 0 && !error ? <p className="text-muted">{t('records.timelineEmpty')}</p> : null}
      {events.length > 0 ? (
        <ol className="space-y-3 border-l-2 border-line pl-4">
          {events.map((event) => (
            <li key={`${event.type}-${event.id}`} className={cn(cardClass, 'relative space-y-0 p-4')}>
              <span className="absolute -left-[1.4rem] top-5 h-3 w-3 rounded-full bg-brand" aria-hidden />
              <p className="text-sm font-medium text-brand-dark">{t(`records.event.${event.type}`)}</p>
              <p className="text-sm text-muted">{formatDateTime(event.at)} · {event.clinicName}</p>
              <Body event={event} canOpenVisits={canOpenVisits} />
            </li>
          ))}
        </ol>
      ) : null}
      {next ? (
        <Button type="button" variant="outline" onClick={() => load(next)}>
          {t('records.loadMore')}
        </Button>
      ) : null}
    </section>
  );
}

function Body({ event, canOpenVisits }: { event: TimelineEvent; canOpenVisits: boolean }) {
  switch (event.type) {
    case 'VISIT': {
      const visit = event.data as unknown as Visit;
      return (
        <div className="mt-1 space-y-1 text-sm">
          <p>{t('records.visit.with', { doctor: visit.doctorName })}</p>
          {visit.chiefComplaint ? <p>{visit.chiefComplaint}</p> : null}
          {canOpenVisits ? (
            <Link href={`/visits/${visit.id}`} className="font-medium text-brand-dark">{t('records.visit.open')}</Link>
          ) : null}
        </div>
      );
    }
    case 'VITALS':
      return <p className="mt-1 text-sm">{summarise(event.data as unknown as Vital)}</p>;
    case 'ALLERGY': {
      const allergy = event.data as unknown as Allergy;
      return (
        <p className="mt-1 text-sm">
          {allergy.substance} · {t(`records.allergy.severities.${allergy.severity}`)}
          {allergy.reaction ? ` · ${allergy.reaction}` : ''}
        </p>
      );
    }
    case 'ATTACHMENT': {
      const file = event.data as unknown as Attachment;
      return <p className="mt-1 text-sm">{file.fileName} · {t(`records.files.kinds.${file.kind}`)}</p>;
    }
    case 'CASE_FORM': {
      const form = event.data as { visitId: string; templateName: string; version: number };
      return (
        <p className="mt-1 text-sm">
          {form.templateName} ({t('forms.version', { version: form.version })}){' '}
          {canOpenVisits ? <Link href={`/visits/${form.visitId}`} className="font-medium text-brand-dark">{t('records.visit.open')}</Link> : null}
        </p>
      );
    }
    case 'PRESCRIPTION': {
      const rx = event.data as PrescriptionEvent;
      return (
        <p className="mt-1 text-sm">
          {t('rx.doctor', { name: rx.doctorName })} · {rx.medicines.join(', ')}{' '}
          <Link href={`/prescriptions/${event.id}`} className="font-medium text-brand-dark">{t('rx.open')}</Link>
        </p>
      );
    }
  }
}
