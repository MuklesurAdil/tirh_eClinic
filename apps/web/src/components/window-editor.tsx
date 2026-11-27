'use client';

import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { t } from '@/lib/i18n';

export type WindowRow = { weekday: number; start: string; end: string; slotMinutes: number };

/** Editable list of weekly time windows. Used for availability (with slot length) and opening hours (without). */
export function WindowEditor({
  rows,
  onChange,
  withSlot,
  disabled = false,
}: {
  rows: WindowRow[];
  onChange: (rows: WindowRow[]) => void;
  withSlot: boolean;
  disabled?: boolean;
}) {
  function update(index: number, patch: Partial<WindowRow>) {
    onChange(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  }

  return (
    <div className="space-y-3">
      {rows.map((row, index) => (
        <div
          key={index}
          className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--line)] p-3 md:grid-cols-[1.4fr_1fr_1fr_1fr_auto] md:items-end"
        >
          <SelectField label={t('clinics.day')} value={String(row.weekday)} disabled={disabled} onChange={(event) => update(index, { weekday: Number(event.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 0].map((day) => (
              <option key={day} value={day}>{t(`weekdays.${day}`)}</option>
            ))}
          </SelectField>
          <TextField label={t('clinics.start')} type="time" value={row.start} disabled={disabled} onChange={(event) => update(index, { start: event.target.value })} required />
          <TextField label={t('clinics.end')} type="time" value={row.end} disabled={disabled} onChange={(event) => update(index, { end: event.target.value })} required />
          {withSlot ? (
            <TextField label={t('clinics.slotMinutes')} type="number" min={5} max={240} step={5} value={row.slotMinutes} disabled={disabled} onChange={(event) => update(index, { slotMinutes: Number(event.target.value) })} required />
          ) : (
            <span className="hidden md:block" />
          )}
          {disabled ? null : (
            <Button type="button" variant="outline" onClick={() => onChange(rows.filter((_, position) => position !== index))}>
              {t('clinics.remove')}
            </Button>
          )}
        </div>
      ))}
      {disabled ? null : (
        <Button type="button" variant="secondary" onClick={() => onChange([...rows, { weekday: 1, start: '10:00', end: '13:00', slotMinutes: 15 }])}>
          {t('clinics.addWindow')}
        </Button>
      )}
    </div>
  );
}
