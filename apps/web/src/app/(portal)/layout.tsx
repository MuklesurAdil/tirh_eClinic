'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Shell } from '@/components/shell';
import { PageShell, toneForRole } from '@/components/ui/page-shell';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace('/login');
    else if (user.mustChangePassword) router.replace('/first-login');
  }, [ready, router, user]);

  if (!ready || !user || user.mustChangePassword) {
    return (
      <PageShell
        tone={user ? toneForRole(user.role, user.isClinicManager) : 'public'}
        className="flex min-h-screen items-center justify-center"
      >
        <p className="p-8 text-sm text-muted" role="status">{t('common.loading')}</p>
      </PageShell>
    );
  }

  return <Shell>{children}</Shell>;
}
