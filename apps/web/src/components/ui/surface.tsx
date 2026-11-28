'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';

/** Single surface token — prefer Card / cardClass over ad-hoc border+bg classes. */
export const cardClass = 'surface-card space-y-4 p-5';
/** Flush panel (hero strips, media frames) — same border/shadow, no default padding. */
export const panelClass = 'surface-card overflow-hidden';
export const listClass = 'surface-card divide-y divide-line overflow-hidden';

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn(cardClass, className)}>{children}</section>;
}

/** White surface list with dividers (tables of rows, file lists, etc.). */
export function DividedList({ className, children }: { className?: string; children: React.ReactNode }) {
  return <ul className={cn(listClass, className)}>{children}</ul>;
}

export function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' }) {
  const tones = {
    neutral: 'bg-canvas text-muted',
    success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning',
    danger: 'bg-danger-soft text-danger',
    info: 'bg-info-soft text-info',
  };
  return <span className={cn('inline-flex min-h-6 items-center rounded-pill px-2 text-xs font-medium', tones[tone])}>{children}</span>;
}

export function Notice({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'danger' | 'success' }) {
  const tones = {
    info: 'border-info bg-info-soft text-info',
    danger: 'border-danger bg-danger-soft text-danger',
    success: 'border-success bg-success-soft text-success',
  };
  return (
    <p role={tone === 'danger' ? 'alert' : 'status'} className={cn('rounded-control border px-3 py-2 text-sm', tones[tone])}>
      {children}
    </p>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-control border border-dashed border-line bg-canvas/60 px-4 py-6">
      <svg width="72" height="48" viewBox="0 0 72 48" aria-hidden className="text-brand">
        <rect x="4" y="8" width="40" height="28" rx="8" fill="currentColor" opacity="0.15" />
        <path d="M14 22h20M14 28h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="54" cy="18" r="10" fill="currentColor" opacity="0.25" />
      </svg>
      <div>
        <p className="font-medium">{title}</p>
        {body ? <p className="mt-1 text-sm text-muted">{body}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, intro, action }: { title: string; intro?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {intro ? <p className="mt-2 max-w-2xl text-sm text-muted">{intro}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-control bg-line/80', className)} />;
}

export function Modal({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm" />
        <Dialog.Content className="glass fixed left-1/2 top-1/2 z-50 w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-control border border-line p-5 shadow-lift">
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <div className="mt-3">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function FadeIn({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      {children}
    </motion.div>
  );
}
