import { istToUtc, utcToIst, weekdayOfDate } from '@eclinic/shared';

export type AvailabilityWindow = {
  weekday: number;
  startMinute: number;
  endMinute: number;
  slotMinutes: number;
};

export type Slot = { startsAt: Date; endsAt: Date };

export const MAX_BOOKING_DAYS_AHEAD = 60;

/**
 * Slots for one IST calendar date. A window of 10:00 to 12:00 with 30 minute
 * slots yields 10:00, 10:30, 11:00 and 11:30. A trailing partial slot is dropped.
 */
export function generateSlotsForDate(date: string, windows: AvailabilityWindow[]): Slot[] {
  const weekday = weekdayOfDate(date);
  const slots = new Map<number, Slot>();
  for (const window of windows) {
    if (window.weekday !== weekday) continue;
    for (let start = window.startMinute; start + window.slotMinutes <= window.endMinute; start += window.slotMinutes) {
      const startsAt = istToUtc(date, start);
      slots.set(startsAt.getTime(), { startsAt, endsAt: istToUtc(date, start + window.slotMinutes) });
    }
  }
  return [...slots.values()].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** The generated slot that starts exactly at this instant, if there is one. */
export function findSlot(startsAt: Date, windows: AvailabilityWindow[]): Slot | undefined {
  const { date } = utcToIst(startsAt);
  return generateSlotsForDate(date, windows).find((slot) => slot.startsAt.getTime() === startsAt.getTime());
}

export function overlaps(a: Slot, b: Slot): boolean {
  return a.startsAt < b.endsAt && a.endsAt > b.startsAt;
}
