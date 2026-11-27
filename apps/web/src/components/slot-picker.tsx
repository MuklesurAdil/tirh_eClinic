'use client';

import { useEffect, useState } from 'react';
import { Notice } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/fields';
import { api, errorText } from '@/lib/api';
import { addDays, formatTime, todayInIst } from '@/lib/datetime';
import { t } from '@/lib/i18n';

type Slot = { startsAt: string; endsAt: string; available: boolean };

/** Date field plus the day's slots for one clinic. Picking a slot calls onPick with its UTC instant. */
export function SlotPicker({
  clinicId,
  onPick,
  busy = false,
  refreshKey = 0,
  source = 'account',
}: {
  clinicId: string;
  onPick: (startsAt: string) => void;
  busy?: boolean;
  /** Change this value to reload the day's slots, for example after a booking. */
  refreshKey?: number;
  /** Public slots do not need a signed-in visitor. Booking still does. */
  source?: 'account' | 'public';
}) {
  const [date, setDate] = useState(() => addDays(todayInIst(), 1));
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!clinicId || !date) return;
    let active = true;
    setLoading(true);
    setError('');
    const path = source === 'public'
      ? `/appointments/public-slots?clinicId=${encodeURIComponent(clinicId)}&date=${date}`
      : `/appointments/slots?clinicId=${encodeURIComponent(clinicId)}&date=${date}`;
    api<{ slots: Slot[] }>(path)
      .then((result) => {
        if (active) setSlots(result.slots);
      })
      .catch((caught) => {
        if (active) {
          setSlots([]);
          setError(errorText(caught));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clinicId, date, refreshKey, source]);

  return (
    <div className="space-y-3">
      <DateField label={t('appointments.date')} value={date} min={todayInIst()} onChange={(event) => setDate(event.target.value)} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <p className="text-sm font-medium">{t('appointments.slots')}</p>
      {loading ? (
        <p className="text-[var(--muted)]">{t('common.loading')}</p>
      ) : slots.length === 0 ? (
        <p className="text-[var(--muted)]">{t('appointments.noSlots')}</p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {slots.map((slot) => (
            <Button
              key={slot.startsAt}
              type="button"
              variant={slot.available ? 'secondary' : 'outline'}
              disabled={!slot.available || busy}
              onClick={() => onPick(slot.startsAt)}
              className={slot.available ? undefined : 'line-through'}
            >
              {formatTime(slot.startsAt)}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
