import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PageShell } from '@/components/ui/page-shell';
import { cn } from '@/lib/cn';
import { cardClass } from '@/components/ui/surface';

export default function ForbiddenPage() {
  return (
    <PageShell tone="error" className="flex min-h-screen items-center justify-center px-4">
      <main id="main" tabIndex={-1} className={cn(cardClass, 'w-full max-w-lg space-y-4 p-6')}>
        <h1 className="text-2xl font-semibold">You do not have permission</h1>
        <p className="text-sm text-muted">You do not have permission to do this. Ask your clinic admin for access.</p>
        <Button asChild>
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </main>
    </PageShell>
  );
}
