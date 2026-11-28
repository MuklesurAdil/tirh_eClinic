'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { PageShell } from '@/components/ui/page-shell';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function HomePage() {
  const { user, ready } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace('/login');
    else if (user.mustChangePassword) router.replace('/first-login');
    else router.replace('/dashboard');
  }, [ready, router, user]);
  return (
    <PageShell tone="public" className="flex min-h-screen items-center justify-center">
      <p className="p-8 text-sm text-muted">{t('common.loading')}</p>
    </PageShell>
  );
}
