'use client';

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Notice } from '@/components/shell';
import { PageShell } from '@/components/ui/page-shell';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { cardClass } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';

type Board = {
  clinicName: string;
  nowServing: number | null;
  next: number | null;
  waitingCount: number;
  estimatedWaitMinutes: number;
};

export default function WaitingRoomBoardPage() {
  const params = useParams<{ clinicId: string }>();
  const clinicId = params.clinicId;
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setBoard(await api<Board>(`/queue/board/${clinicId}`));
      setError('');
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }, [clinicId]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <PageShell tone="public">
      <main id="main" className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-8 px-6 py-10">
        <div>
          <p className="text-sm font-medium text-brand">{t('appName')}</p>
          <h1 className="mt-2 text-3xl font-semibold">{board?.clinicName ?? t('board.title')}</h1>
        </div>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <section className="grid gap-4 sm:grid-cols-2" aria-live="polite">
          <div className={cn(cardClass, 'p-6')}>
            <p className="text-sm font-medium text-muted">{t('board.now')}</p>
            <p className="text-6xl font-semibold text-brand-dark">{board?.nowServing ?? '—'}</p>
          </div>
          <div className={cn(cardClass, 'p-6')}>
            <p className="text-sm font-medium text-muted">{t('board.next')}</p>
            <p className="text-6xl font-semibold">{board?.next ?? '—'}</p>
            <p className="mt-2 text-sm text-muted">
              {board?.next == null
                ? t('board.empty')
                : board.estimatedWaitMinutes
                  ? t('board.wait', { minutes: board.estimatedWaitMinutes })
                  : t('queue.estimatedNow')}
            </p>
            <p className="text-sm text-muted">{t('board.waiting', { count: board?.waitingCount ?? 0 })}</p>
          </div>
        </section>
      </main>
    </PageShell>
  );
}
