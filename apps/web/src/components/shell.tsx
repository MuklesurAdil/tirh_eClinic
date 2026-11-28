'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Calendar,
  ClipboardList,
  FileText,
  Home,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Stethoscope,
  Sun,
  UserRound,
  Users,
  Video,
  Building2,
  Pill,
} from 'lucide-react';
import { AuthBackdrop } from '@/components/auth-backdrop';
import { Button } from '@/components/ui/button';
import { PageShell, toneForRole } from '@/components/ui/page-shell';
import { FadeIn, Notice, PageHeader } from '@/components/ui/surface';
import { messages } from '@/lib/messages';
import { t } from '@/lib/i18n';
import { canOpenRecords } from '@/lib/records';
import { useSession, type SessionUser } from '@/lib/session';

/** Thin aliases — prefer importing directly from `components/ui`. */
export { Notice };
export function PageTitle({ title, intro }: { title: string; intro?: string }) {
  return <PageHeader title={title} intro={intro} />;
}

export function PrimaryButton({
  children,
  className,
  loading,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <Button type="button" className={className} loading={loading} {...props}>
      {children}
    </Button>
  );
}

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return <AuthBackdrop title={title}>{children}</AuthBackdrop>;
}

const ICONS: Record<string, typeof Home> = {
  '/dashboard': Home,
  '/users': Users,
  '/clinics': Building2,
  '/appointments': Calendar,
  '/queue': ClipboardList,
  '/records': FileText,
  '/consult': Video,
  '/prescriptions/lookup': FileText,
  '/medicines': Pill,
  '/invoices': Receipt,
  '/account': UserRound,
};

function linksFor(user: SessionUser) {
  const items = [{ href: '/dashboard', label: t('nav.dashboard') }];
  const canManageUsers =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    (user.role === 'DOCTOR' && user.permissions.includes('CAN_CREATE_STAFF')) ||
    Boolean(user.isClinicManager);
  if (canManageUsers) items.push({ href: '/users', label: t('nav.users') });
  if (user.role !== 'PATIENT') items.push({ href: '/clinics', label: t('nav.clinics') });
  items.push({ href: '/appointments', label: t('nav.appointments') });
  if (user.role !== 'PATIENT') items.push({ href: '/queue', label: t('nav.queue') });
  if (canOpenRecords(user)) items.push({ href: '/records', label: t('nav.records') });
  if (user.role === 'DOCTOR') items.push({ href: '/consult', label: t('nav.consult') });
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
    items.push({ href: '/prescriptions/lookup', label: t('nav.rxLookup') });
  }
  const canMedicines =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    user.role === 'DOCTOR' ||
    Boolean(user.isClinicManager);
  if (canMedicines) items.push({ href: '/medicines', label: t('nav.medicines') });
  const canBill =
    user.role === 'DOCTOR' ||
    user.role === 'ADMIN' ||
    user.role === 'SUPER_ADMIN' ||
    user.role === 'PATIENT' ||
    (user.role === 'STAFF' && user.permissions.includes('BILLING'));
  if (canBill) items.push({ href: '/invoices', label: user.role === 'PATIENT' ? t('nav.invoices') : t('nav.billing') });
  items.push({ href: '/account', label: t('nav.account') });
  return items;
}

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));
  }, []);
  return (
    <Button
      type="button"
      variant="outline"
      className="w-11 px-0"
      aria-label={dark ? 'Use light mode' : 'Use dark mode'}
      onClick={() => {
        const next = !document.documentElement.classList.contains('dark');
        document.documentElement.classList.toggle('dark', next);
        localStorage.setItem('eclinic-theme', next ? 'dark' : 'light');
        setDark(next);
      }}
    >
      {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </Button>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  if (!user) return null;
  const links = linksFor(user);
  const patientBar = user.role === 'PATIENT' ? links.filter((link) => ['/dashboard', '/appointments', '/records', '/invoices', '/account'].includes(link.href)).slice(0, 5) : [];

  const tone = toneForRole(user.role, user.isClinicManager);

  return (
    <PageShell tone={tone}>
      <div className={`min-h-screen min-w-0 md:grid ${open ? 'md:grid-cols-[240px_minmax(0,1fr)]' : 'md:grid-cols-[76px_minmax(0,1fr)]'}`}>
        <aside className="glass-bar border-b border-line md:border-b-0 md:border-r">
          <div className="flex items-center justify-between px-4 py-5">
            {open ? (
              <div>
                <p className="text-lg font-semibold text-brand-dark">{t('appName')}</p>
                <p className="text-xs text-muted">{t('tagline')}</p>
              </div>
            ) : <Stethoscope className="h-5 w-5 text-brand" />}
            <Button type="button" variant="ghost" className="hidden w-11 px-0 md:inline-flex" aria-label={open ? 'Collapse menu' : 'Expand menu'} onClick={() => setOpen((value) => !value)}>
              <Menu className="h-5 w-5" />
            </Button>
          </div>
          <nav className="flex gap-2 overflow-x-auto px-3 pb-4 md:flex-col" aria-label="Primary">
            {links.map((link) => {
              const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
              const Icon = ICONS[link.href] ?? Home;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-control px-3 py-2 text-sm font-medium ${active ? 'bg-brand text-white' : 'text-ink hover:bg-canvas'}`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden />
                  {open ? link.label : <span className="md:sr-only">{link.label}</span>}
                </Link>
              );
            })}
          </nav>
        </aside>
        <div className="pb-20 md:pb-0">
          {offline ? <p role="status" className="bg-warning-soft px-4 py-2 text-sm text-warning">{messages.offline}</p> : null}
          <header className="glass-bar sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line px-4 py-3 md:px-8">
            <p className="text-sm text-muted">
              {user.name} · {user.isClinicManager ? t('roles.CLINIC_MANAGER') : t(`roles.${user.role}`)}
              {user.role === 'DOCTOR' && (user.clinics?.length ?? 0) > 1 ? ` · ${user.clinics!.map((clinic) => clinic.name).join(', ')}` : ''}
            </p>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Button
                type="button"
                variant="outline"
                leftIcon={LogOut}
                onClick={async () => {
                  await signOut();
                  router.replace('/login');
                }}
              >
                {t('common.signOut')}
              </Button>
            </div>
          </header>
          <FadeIn>
            <main id="main" tabIndex={-1} className="relative min-w-0 overflow-x-hidden px-4 py-6 md:px-8 md:py-8">
              <div className="page-shell__header-strip" aria-hidden />
              <div className="relative min-w-0 max-w-full">{children}</div>
            </main>
          </FadeIn>
          {patientBar.length > 0 ? (
            <nav className="glass-bar fixed inset-x-0 bottom-0 z-20 flex border-t border-line md:hidden" aria-label="Patient">
              {patientBar.map((link) => {
                const Icon = ICONS[link.href] ?? Home;
                const active = pathname === link.href;
                return (
                  <Link key={link.href} href={link.href} className={`flex min-h-11 flex-1 flex-col items-center justify-center text-[11px] ${active ? 'text-brand-dark' : 'text-muted'}`}>
                    <Icon className="h-5 w-5" aria-hidden />
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </div>
      </div>
    </PageShell>
  );
}
