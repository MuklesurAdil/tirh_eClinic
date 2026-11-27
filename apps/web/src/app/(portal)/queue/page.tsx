'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type Token = {
  id: string;
  number: number;
  status: 'WAITING' | 'IN_CONSULTATION' | 'DONE' | 'SKIPPED';
  name: string;
  estimatedWaitMinutes: number | null;
};
type Snapshot = {
  nowServing: Token | null;
  next: Token | null;
  waitingCount: number;
  minutesPerPatient: number;
  tokens: Token[];
};
type ClinicChoice = { id: string; name: string };

const POLL_MS = 5000;
const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';

export default function QueuePage() {
  const { user } = useSession();
  const [clinics, setClinics] = useState<ClinicChoice[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const allowed = Boolean(user && user.role !== 'PATIENT');
  const canOperate = user?.role === 'DOCTOR' || user?.role === 'STAFF';

  useEffect(() => {
    if (!allowed) return;
    api<ClinicChoice[]>('/clinics')
      .then((list) => {
        setClinics(list);
        setClinicId((current) => current || list[0]?.id || '');
      })
      .catch((caught) => setError(errorText(caught)));
  }, [allowed]);

  const refresh = useCallback(async () => {
    if (!clinicId) return;
    try {
      setSnapshot(await api<Snapshot>(`/queue/clinics/${clinicId}`));
    } catch (caught) {
      setError(errorText(caught));
    }
  }, [clinicId]);

  useEffect(() => {
    if (!allowed || !clinicId) return;
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [allowed, clinicId, refresh]);

  if (!user || !allowed) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('queue.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  async function act(work: () => Promise<Snapshot | { number: number } | void>, done?: (result: unknown) => string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await work();
      if (done) setMessage(done(result));
      await refresh();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  function issue(event: FormEvent) {
    event.preventDefault();
    return act(
      async () => {
        const token = await api<{ number: number }>(`/queue/clinics/${clinicId}/tokens`, {
          method: 'POST',
          body: JSON.stringify({ walkInName: name, walkInMobile: mobile }),
        });
        setName('');
        setMobile('');
        return token;
      },
      (result) => t('queue.issued', { number: (result as { number: number }).number }),
    );
  }

  const callNext = () => act(() => api<Snapshot>(`/queue/clinics/${clinicId}/call-next`, { method: 'POST' }));
  const transition = (tokenId: string, action: 'complete' | 'skip') =>
    act(() => api<Snapshot>(`/queue/tokens/${tokenId}/${action}`, { method: 'POST' }));

  return (
    <div className="space-y-6">
      <PageTitle title={t('queue.title')} intro={t('queue.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      {!canOperate ? <Notice>{t('queue.readOnlyNote')}</Notice> : null}

      <SelectField label={t('queue.clinic')} value={clinicId} onChange={(event) => { setClinicId(event.target.value); setSnapshot(null); }}>
        {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
      </SelectField>

      <section className="grid gap-4 md:grid-cols-2">
        <div className={card} aria-live="polite">
          <p className="text-sm font-medium text-[var(--muted)]">{t('queue.nowServing')}</p>
          {snapshot?.nowServing ? (
            <>
              <p className="text-5xl font-semibold text-[var(--brand-dark)]">{snapshot.nowServing.number}</p>
              <p className="text-lg">{snapshot.nowServing.name}</p>
              {canOperate ? (
                <div className="flex flex-wrap gap-2">
                  <PrimaryButton disabled={busy} onClick={() => transition(snapshot.nowServing!.id, 'complete')}>{t('queue.complete')}</PrimaryButton>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => transition(snapshot.nowServing!.id, 'skip')}>
                    {t('queue.skip')}
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-2xl text-[var(--muted)]">{t('queue.nobody')}</p>
          )}
        </div>
        <div className={card}>
          <p className="text-sm font-medium text-[var(--muted)]">{t('queue.next')}</p>
          {snapshot?.next ? (
            <>
              <p className="text-5xl font-semibold">{snapshot.next.number}</p>
              <p className="text-lg">{snapshot.next.name}</p>
            </>
          ) : (
            <p className="text-2xl text-[var(--muted)]">{t('queue.nobody')}</p>
          )}
          <p className="text-sm text-[var(--muted)]">{t('queue.waiting', { count: snapshot?.waitingCount ?? 0 })}</p>
          {snapshot?.next ? (
            <p className="text-sm">
              {snapshot.next.estimatedWaitMinutes
                ? t('queue.estimated', { minutes: snapshot.next.estimatedWaitMinutes })
                : t('queue.estimatedNow')}
            </p>
          ) : null}
          {canOperate ? (
            <PrimaryButton disabled={busy} onClick={callNext}>{t('queue.callNext')}</PrimaryButton>
          ) : null}
        </div>
      </section>

      {canOperate ? (
        <form className={`${card} md:grid md:grid-cols-[1fr_1fr_auto] md:items-end md:gap-4 md:space-y-0`} onSubmit={issue}>
          <TextField label={t('queue.name')} value={name} onChange={(event) => setName(event.target.value)} required minLength={2} />
          <TextField label={t('queue.mobile')} inputMode="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} />
          <PrimaryButton type="submit" disabled={busy}>{t('queue.issue')}</PrimaryButton>
        </form>
      ) : null}

      {snapshot && snapshot.tokens.length === 0 ? <p className="text-[var(--muted)]">{t('queue.empty')}</p> : null}
      {snapshot && snapshot.tokens.length > 0 ? (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {snapshot.tokens.map((token) => (
            <li key={token.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{t('queue.token', { number: token.number })} · {token.name}</p>
                <p className="text-sm text-[var(--muted)]">
                  {t(`queue.status.${token.status}`)}
                  {token.status === 'WAITING' && token.estimatedWaitMinutes != null
                    ? ` · ${token.estimatedWaitMinutes ? t('queue.estimated', { minutes: token.estimatedWaitMinutes }) : t('queue.estimatedNow')}`
                    : ''}
                </p>
              </div>
              {canOperate && token.status === 'WAITING' ? (
                <Button type="button" variant="outline" disabled={busy} onClick={() => transition(token.id, 'skip')}>
                  {t('queue.skip')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
