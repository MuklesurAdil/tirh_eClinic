'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { messages } from '@/lib/messages';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4">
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
  );
}
