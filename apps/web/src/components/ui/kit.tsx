'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/fields';
import { EmptyState, Modal, Skeleton } from '@/components/ui/surface';
import { cn } from '@/lib/cn';

export function Tabs({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label={label}>
      {tabs.map((tab) => {
        const selected = tab.id === value;
        return (
          <Button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            variant={selected ? 'primary' : 'outline'}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </Button>
        );
      })}
    </div>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-4 flex flex-wrap gap-2" aria-label="Progress">
      {steps.map((step, index) => {
        const active = index === current;
        const done = index < current;
        return (
          <li
            key={step}
            className={cn(
              'inline-flex min-h-11 items-center rounded-pill px-3 text-xs font-medium',
              active ? 'bg-brand text-white' : done ? 'bg-brand-soft text-brand-dark' : 'bg-canvas text-muted',
            )}
            aria-current={active ? 'step' : undefined}
          >
            {index + 1}. {step}
          </li>
        );
      })}
    </ol>
  );
}

export function RadioGroup({
  label,
  name,
  value,
  options,
  onChange,
}: {
  label: string;
  name: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="text-sm font-medium text-ink">
      <legend>{label}</legend>
      <div className="mt-1 grid gap-2">
        {options.map((option) => (
          <label key={option.value} className="flex min-h-11 items-center gap-2 rounded-control border border-line px-3 font-normal">
            <input
              type="radio"
              name={name}
              className="h-5 w-5 accent-[var(--brand)]"
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Drawer({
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
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40">
      <Button type="button" variant="ghost" className="absolute inset-0 h-full w-full rounded-none bg-slate-900/40 hover:bg-slate-900/40" aria-label="Close" onClick={onClose} />
      <aside className="glass absolute inset-y-0 right-0 flex w-[min(24rem,100%)] flex-col gap-4 border-l border-line p-5 shadow-lift" role="dialog" aria-label={title}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel = 'Delete',
  pending,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel?: string;
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <p className="text-sm text-muted">{body}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" variant="danger" loading={pending} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export type TableColumn<T> = {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
};

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  empty,
  loading,
  searchText,
  actions,
}: {
  rows: T[];
  columns: TableColumn<T>[];
  empty: string;
  loading?: boolean;
  searchText?: (row: T) => string;
  actions?: (row: T) => React.ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(0);
  const pageSize = 8;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = needle && searchText ? rows.filter((row) => searchText(row).toLowerCase().includes(needle)) : rows;
    if (!sortKey) return matched;
    const column = columns.find((item) => item.key === sortKey);
    if (!column?.sortValue) return matched;
    return [...matched].sort((left, right) => {
      const a = column.sortValue!(left);
      const b = column.sortValue!(right);
      const order = a < b ? -1 : a > b ? 1 : 0;
      return direction === 'asc' ? order : -order;
    });
  }, [columns, direction, query, rows, searchText, sortKey]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice(page * pageSize, page * pageSize + pageSize);

  useEffect(() => {
    setPage(0);
  }, [query, rows.length]);

  if (loading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-11" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {searchText ? <TextField label="Search" value={query} onChange={(event) => setQuery(event.target.value)} /> : null}
      {visible.length === 0 ? <EmptyState title={empty} /> : (
        <>
          <div className="hidden overflow-hidden rounded-control border border-line bg-paper md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-muted">
                <tr>
                  {columns.map((column) => (
                    <th key={column.key} className="px-3 py-3 font-medium">
                      {column.sortValue ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setDirection(sortKey === column.key && direction === 'asc' ? 'desc' : 'asc');
                            setSortKey(column.key);
                          }}
                        >
                          {column.header}
                        </Button>
                      ) : column.header}
                    </th>
                  ))}
                  {actions ? <th className="px-3 py-3 font-medium">Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id} className="border-b border-line last:border-0">
                    {columns.map((column) => <td key={column.key} className="px-3 py-3">{column.cell(row)}</td>)}
                    {actions ? <td className="px-3 py-3">{actions(row)}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 md:hidden">
            {visible.map((row) => (
              <article key={row.id} className="space-y-2 rounded-control border border-line bg-paper p-4">
                {columns.map((column) => (
                  <p key={column.key}><span className="text-muted">{column.header}: </span>{column.cell(row)}</p>
                ))}
                {actions ? <div className="flex flex-wrap gap-2">{actions(row)}</div> : null}
              </article>
            ))}
          </div>
        </>
      )}
      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="outline" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Back</Button>
          <span className="text-sm text-muted">{page + 1} / {pages}</span>
          <Button type="button" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage((current) => current + 1)}>Next</Button>
        </div>
      ) : null}
    </div>
  );
}

export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 500);
      setShown(Math.round(value * progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown.toLocaleString('en-IN')}</>;
}
