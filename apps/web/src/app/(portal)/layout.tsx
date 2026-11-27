'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Shell } from '@/components/shell';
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

  if (!ready || !user || user.mustChangePassword) return <p className="p-8" role="status">{t('common.loading')}</p>;
  return <Shell>{children}</Shell>;
}
