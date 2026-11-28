'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PageShell } from '@/components/ui/page-shell';
import { messages } from '@/lib/messages';
import { cn } from '@/lib/cn';
import { cardClass } from '@/components/ui/surface';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <PageShell tone="error" className="flex min-h-screen items-center justify-center px-4">
      <main id="main" tabIndex={-1} className={cn(cardClass, 'w-full max-w-lg space-y-4 p-6')}>
        <h1 className="text-2xl font-semibold">Something went wrong</h1>
        <p className="text-sm text-muted">{messages.server}</p>
        {error.digest ? <p className="text-xs text-muted">Reference {error.digest}</p> : null}
        <div className="flex gap-2">
          <Button type="button" onClick={reset}>Retry</Button>
          <Button type="button" variant="outline" asChild>
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
        </div>
      </main>
    </PageShell>
  );
}
