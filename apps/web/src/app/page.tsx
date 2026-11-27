'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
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
  return <p className="p-8">{t('common.loading')}</p>;
}
