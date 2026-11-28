'use client';

import { PageShell } from '@/components/ui/page-shell';
import { Card } from '@/components/ui/surface';

export function AuthBackdrop({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <PageShell tone="public" className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
      <main id="main" tabIndex={-1} className="relative z-[1] w-full max-w-xl sm:max-w-2xl">
        <p className="text-sm font-medium text-brand-dark">TIRH eClinic</p>
        <h1 className="mt-2 text-3xl font-semibold text-ink sm:text-4xl">{title}</h1>
        <Card className="mt-6 space-y-5 p-6 text-ink sm:p-8">{children}</Card>
      </main>
    </PageShell>
  );
}
