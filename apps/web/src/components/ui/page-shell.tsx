'use client';

import { useEffect } from 'react';
import { cn } from '@/lib/cn';

export type PageTone = 'public' | 'patient' | 'doctor' | 'staff' | 'admin' | 'error';

export function toneForRole(role?: string, isClinicManager?: boolean): PageTone {
  if (!role) return 'public';
  if (role === 'PATIENT') return 'patient';
  if (role === 'DOCTOR') return 'doctor';
  if (role === 'STAFF' || isClinicManager) return 'staff';
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return 'admin';
  return 'public';
}

/** Shared page background. Pages must not set their own background colour. */
export function PageShell({
  tone,
  children,
  className,
  withHeaderStrip = false,
}: {
  tone: PageTone;
  children: React.ReactNode;
  className?: string;
  withHeaderStrip?: boolean;
}) {
  useEffect(() => {
    document.documentElement.dataset.page = tone;
    return () => {
      delete document.documentElement.dataset.page;
    };
  }, [tone]);

  return (
    <div className={cn('page-shell relative', `page-shell--${tone}`, className)}>
      {(tone === 'public' || tone === 'error') ? <div className="page-shell__pattern" aria-hidden /> : null}
      {withHeaderStrip ? <div className="page-shell__header-strip" aria-hidden /> : null}
      <div className="relative z-[1]">{children}</div>
    </div>
  );
}
