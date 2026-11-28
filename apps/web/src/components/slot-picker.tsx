'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Notice } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { api, errorText } from '@/lib/api';
import { cn } from '@/lib/cn';
import { addDays, formatDayMonth, formatTime, hourInIst, startOfWeekMonday, todayInIst } from '@/lib/datetime';
import { t } from '@/lib/i18n';

type Slot = { startsAt: string; endsAt: string; available: boolean };

const WEEKDAY_KEYS = ['1', '2', '3', '4', '5', '6', '0'] as const;

function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

/** Week strip plus morning/afternoon slots for one clinic. Picking a slot calls onPick with its UTC instant. */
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
  const today = todayInIst();
  const [weekStart, setWeekStart] = useState(() => startOfWeekMonday(today));
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const days = useMemo(() => weekDays(weekStart), [weekStart]);

  useEffect(() => {
    if (date < today) {
      setDate(today);
      setWeekStart(startOfWeekMonday(today));
      return;
    }
    if (date < weekStart || date > addDays(weekStart, 6)) {
      setWeekStart(startOfWeekMonday(date));
    }
  }, [date, today, weekStart]);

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

  const morning = slots.filter((slot) => hourInIst(slot.startsAt) < 12);
  const afternoon = slots.filter((slot) => hourInIst(slot.startsAt) >= 12);
  const canGoPrev = weekStart > startOfWeekMonday(today);

  function renderGroup(label: string, group: Slot[]) {
    if (group.length === 0) return null;
    return (
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">{label}</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {group.map((slot) => (
            <Button
              key={slot.startsAt}
              type="button"
              variant={slot.available ? 'secondary' : 'outline'}
              disabled={!slot.available || busy}
              onClick={() => onPick(slot.startsAt)}
              className={cn(!slot.available && 'text-[var(--muted)] line-through')}
            >
              {formatTime(slot.startsAt)}
            </Button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 w-10 px-0"
          aria-label={t('appointments.prevWeek')}
          disabled={!canGoPrev}
          onClick={() => {
            const previous = addDays(weekStart, -7);
            setWeekStart(previous);
            const firstEnabled = weekDays(previous).find((day) => day >= today) ?? today;
            setDate(firstEnabled);
          }}
        >
          <ChevronLeft className="h-5 w-5" />
        </Button>
        <p className="text-sm font-medium">{t('appointments.weekOf', { date: formatDayMonth(weekStart) })}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 w-10 px-0"
          aria-label={t('appointments.nextWeek')}
          onClick={() => {
            const next = addDays(weekStart, 7);
            setWeekStart(next);
            setDate(next);
          }}
        >
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {days.map((day, index) => {
          const disabled = day < today;
          const selected = day === date;
          return (
            <Button
              key={day}
              type="button"
              variant={selected ? 'secondary' : 'outline'}
              size="sm"
              disabled={disabled}
              onClick={() => setDate(day)}
              className={cn(
                'h-auto flex-col gap-0.5 rounded-xl px-1 py-2',
                disabled && 'border-transparent opacity-45',
                selected && 'border-[var(--brand)]',
              )}
            >
              <span className="text-[10px] font-medium uppercase tracking-wide sm:text-xs">
                {t(`weekdays.short.${WEEKDAY_KEYS[index]}`)}
              </span>
              <span className="text-sm font-semibold tabular-nums">{Number(day.slice(8, 10))}</span>
            </Button>
          );
        })}
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="space-y-4">
        <p className="text-sm font-medium">{t('appointments.slots')}</p>
        {loading ? (
          <p className="text-[var(--muted)]">{t('common.loading')}</p>
        ) : slots.length === 0 ? (
          <p className="text-[var(--muted)]">{t('appointments.noSlots')}</p>
        ) : (
          <>
            {renderGroup(t('appointments.morning'), morning)}
            {renderGroup(t('appointments.afternoon'), afternoon)}
          </>
        )}
      </div>
    </div>
  );
}
