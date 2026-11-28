'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/fields';
import { ConfirmDialog } from '@/components/ui/kit';
import { ApiError, api } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { cardClass as card } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';

type Item = {
  medicineName: string;
  potency: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
};

type Prescription = {
  id: string;
  status: 'DRAFT' | 'ISSUED';
  doctorName: string;
  doctorRegistrationNumber: string | null;
  notes?: string | null;
  items: { id?: string; medicineName: string; potency: string | null; dosage: string; frequency: string | null; duration: string | null; instructions: string | null }[];
  issuedAt: string | null;
  hasPdf: boolean;
};

type Hit = {
  medicineName: string;
  potency?: string | null;
  dosage?: string | null;
  frequency?: string | null;
  duration?: string | null;
  instructions?: string | null;
  source: string;
};

const blankItem = (): Item => ({ medicineName: '', potency: '', dosage: '', frequency: '', duration: '', instructions: '' });

export function PrescriptionPanel({ visitId, canWrite, hasRegistration }: { visitId: string; canWrite: boolean; hasRegistration: boolean }) {
  const [list, setList] = useState<Prescription[]>([]);
  const [items, setItems] = useState<Item[]>([blankItem()]);
  const [pendingItem, setPendingItem] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setList(await api<Prescription[]>(`/visits/${visitId}/prescriptions`));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }, [visitId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canWrite || query.trim().length < 2) {
      setHits([]);
      return;
    }
    const timer = setTimeout(() => {
      api<{ catalog: Hit[]; favourites: Hit[]; recent: Hit[] }>(`/medicines/search?q=${encodeURIComponent(query.trim())}`)
        .then((result) => setHits([...result.favourites, ...result.recent, ...result.catalog].slice(0, 12)))
        .catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [canWrite, query]);

  function setItem(index: number, patch: Partial<Item>) {
    setItems((current) => current.map((item, at) => (at === index ? { ...item, ...patch } : item)));
  }

  function applyHit(index: number, hit: Hit) {
    setItem(index, {
      medicineName: hit.medicineName,
      potency: hit.potency ?? '',
      dosage: hit.dosage ?? items[index].dosage,
      frequency: hit.frequency ?? '',
      duration: hit.duration ?? '',
      instructions: hit.instructions ?? '',
    });
    setQuery('');
    setHits([]);
  }

  async function save(event: FormEvent, issue: boolean) {
    event.preventDefault();
    if (issue && !hasRegistration) {
      setError(t('rx.regRequired'));
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          visitId,
          notes: notes || undefined,
          issue,
          items: items
            .filter((item) => item.medicineName.trim() && item.dosage.trim())
            .map((item) => ({
              medicineName: item.medicineName,
              potency: item.potency || undefined,
              dosage: item.dosage,
              frequency: item.frequency || undefined,
              duration: item.duration || undefined,
              instructions: item.instructions || undefined,
            })),
        }),
      });
      setItems([blankItem()]);
      setNotes('');
      setMessage(issue ? t('rx.issued') : t('rx.draftSaved'));
      await load();
    } catch (caught) {
      reportFormError(setError, caught);
      if (caught instanceof ApiError && caught.code === 'REGISTRATION_REQUIRED') setError(t('rx.regRequired'));
    } finally {
      setBusy(false);
    }
  }

  async function download(id: string) {
    setError('');
    try {
      const signed = await api<{ url: string }>(`/prescriptions/${id}/download`);
      window.location.assign(signed.url);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function sendSms(id: string) {
    setError('');
    setMessage('');
    try {
      await api(`/prescriptions/${id}/sms`, { method: 'POST' });
      setMessage(t('rx.smsSent'));
      await load();
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function favourite(item: Item) {
    if (!item.medicineName.trim()) return;
    try {
      await api('/medicines/favourites', {
        method: 'POST',
        body: JSON.stringify({
          medicineName: item.medicineName,
          potency: item.potency || undefined,
          dosage: item.dosage || undefined,
          frequency: item.frequency || undefined,
          duration: item.duration || undefined,
          instructions: item.instructions || undefined,
        }),
      });
      setMessage(t('rx.saveFavourite'));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{t('rx.listTitle')}</h2>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}

      {canWrite ? (
        <form className={card} onSubmit={(event) => save(event, true)}>
          <h3 className="font-medium">{t('rx.new')}</h3>
          {!hasRegistration ? <Notice tone="danger">{t('rx.regRequired')}</Notice> : null}
          <TextField label={t('rx.search')} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('rx.medicine')} />
          {hits.length > 0 ? (
            <ul className="divide-y divide-line rounded-control border border-line">
              {hits.map((hit, index) => (
                <li key={`${hit.source}-${hit.medicineName}-${index}`}>
                  <Button type="button" variant="ghost" fullWidth className="justify-start" onClick={() => applyHit(0, hit)}>
                    {hit.medicineName}{hit.potency ? ` ${hit.potency}` : ''} · {hit.source}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}

          {items.map((item, index) => (
            <div key={index} className="space-y-3 rounded-control border border-line p-4">
              <div className="grid gap-3 md:grid-cols-2">
                <TextField label={t('rx.medicine')} value={item.medicineName} onChange={(event) => setItem(index, { medicineName: event.target.value })} required />
                <TextField label={t('rx.potency')} value={item.potency} onChange={(event) => setItem(index, { potency: event.target.value })} />
                <TextField label={t('rx.dosage')} value={item.dosage} onChange={(event) => setItem(index, { dosage: event.target.value })} required />
                <TextField label={t('rx.frequency')} value={item.frequency} onChange={(event) => setItem(index, { frequency: event.target.value })} />
                <TextField label={t('rx.duration')} value={item.duration} onChange={(event) => setItem(index, { duration: event.target.value })} />
                <TextField label={t('rx.instructions')} value={item.instructions} onChange={(event) => setItem(index, { instructions: event.target.value })} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => favourite(item)}>{t('rx.saveFavourite')}</Button>
                {items.length > 1 ? (
                  <Button type="button" variant="danger" onClick={() => setPendingItem(index)}>
                    {t('rx.removeItem')}
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" onClick={() => setItems((current) => [...current, blankItem()])}>
            {t('rx.addItem')}
          </Button>
          <TextArea label={t('rx.notes')} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} />
          <div className="flex flex-wrap gap-2">
            <PrimaryButton type="submit" disabled={busy}>{t('rx.issue')}</PrimaryButton>
            <Button type="button" variant="outline" disabled={busy} onClick={(event) => save(event as unknown as FormEvent, false)}>
              {t('rx.saveDraft')}
            </Button>
          </div>
        </form>
      ) : null}

      {list.length === 0 ? <p className="text-muted">{t('rx.empty')}</p> : null}
      <ul className="space-y-3">
        {list.map((rx) => (
          <li key={rx.id} className={card}>
            <p className="font-medium">
              {rx.status === 'ISSUED' ? t('rx.issuedOn', { date: formatDateTime(rx.issuedAt ?? '') }) : 'Draft'} · {t('rx.doctor', { name: rx.doctorName })}
            </p>
            {rx.doctorRegistrationNumber ? <p className="text-sm text-muted">{t('rx.regNo', { number: rx.doctorRegistrationNumber })}</p> : null}
            <ul className="list-disc pl-5 text-sm">
              {rx.items.map((item, index) => (
                <li key={item.id ?? index}>
                  {[item.medicineName, item.potency].filter(Boolean).join(' ')} — {item.dosage}
                  {item.duration ? ` · ${item.duration}` : ''}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              {rx.hasPdf ? (
                <Button type="button" variant="secondary" onClick={() => download(rx.id)}>
                  {t('rx.download')}
                </Button>
              ) : null}
              {canWrite && rx.status === 'ISSUED' ? (
                <Button type="button" variant="outline" onClick={() => sendSms(rx.id)}>
                  {t('rx.sms')}
                </Button>
              ) : null}
              <Link href={`/prescriptions/${rx.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-sm">
                {t('rx.open')}
              </Link>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={pendingItem !== null}
        title={t('rx.removeItem')}
        body={pendingItem !== null ? items[pendingItem]?.medicineName || t('rx.medicine') : ''}
        confirmLabel={t('rx.removeItem')}
        onClose={() => setPendingItem(null)}
        onConfirm={() => {
          const index = pendingItem;
          setPendingItem(null);
          if (index !== null) setItems((current) => current.filter((_, at) => at !== index));
        }}
      />
    </section>
  );
}
