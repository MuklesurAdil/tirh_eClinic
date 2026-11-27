import { addDaysToDate, istToUtc, todayInIst, utcToIst, weekdayOfDate } from '@eclinic/shared';
import { findSlot, generateSlotsForDate, overlaps, type AvailabilityWindow } from './slots';

const MONDAY = '2027-01-04';
const window = (overrides: Partial<AvailabilityWindow> = {}): AvailabilityWindow => ({
  weekday: 1,
  startMinute: 10 * 60,
  endMinute: 12 * 60,
  slotMinutes: 30,
  ...overrides,
});

describe('slot generation', () => {
  it('builds a grid inside the window', () => {
    expect(weekdayOfDate(MONDAY)).toBe(1);
    const slots = generateSlotsForDate(MONDAY, [window()]);
    expect(slots).toHaveLength(4);
    expect(slots[0].endsAt.getTime() - slots[0].startsAt.getTime()).toBe(30 * 60_000);
  });

  it('drops a trailing partial slot', () => {
    const slots = generateSlotsForDate(MONDAY, [window({ endMinute: 10 * 60 + 50, slotMinutes: 20 })]);
    expect(slots.map((slot) => utcToIst(slot.startsAt).minutes)).toEqual([600, 620]);
  });

  it('merges several windows in order and ignores other weekdays', () => {
    const slots = generateSlotsForDate(MONDAY, [
      window({ startMinute: 17 * 60, endMinute: 18 * 60 }),
      window({ startMinute: 9 * 60, endMinute: 10 * 60 }),
      window({ weekday: 2 }),
    ]);
    expect(slots.map((slot) => utcToIst(slot.startsAt).minutes)).toEqual([540, 570, 1020, 1050]);
  });

  it('returns nothing on a day without availability', () => {
    expect(generateSlotsForDate('2027-01-05', [window()])).toEqual([]);
  });

  it('finds only slots that sit exactly on the grid', () => {
    const windows = [window()];
    expect(findSlot(istToUtc(MONDAY, 10 * 60 + 30), windows)).toBeDefined();
    expect(findSlot(istToUtc(MONDAY, 10 * 60 + 15), windows)).toBeUndefined();
    expect(findSlot(istToUtc(MONDAY, 12 * 60), windows)).toBeUndefined();
  });

  it('detects overlapping slots', () => {
    const [first, second] = generateSlotsForDate(MONDAY, [window()]);
    expect(overlaps(first, second)).toBe(false);
    expect(overlaps(first, first)).toBe(true);
  });
});

describe('timezone handling', () => {
  it('stores 09:00 IST as 03:30 UTC', () => {
    expect(istToUtc(MONDAY, 9 * 60).toISOString()).toBe('2027-01-04T03:30:00.000Z');
  });

  it('puts early-morning IST on the previous UTC day', () => {
    const instant = istToUtc(MONDAY, 30);
    expect(instant.toISOString()).toBe('2027-01-03T19:00:00.000Z');
    expect(utcToIst(instant)).toEqual({ date: MONDAY, minutes: 30, weekday: 1 });
  });

  it('puts late-evening UTC on the next IST day', () => {
    const parts = utcToIst(new Date('2027-01-04T20:00:00.000Z'));
    expect(parts.date).toBe('2027-01-05');
    expect(parts.minutes).toBe(90);
    expect(parts.weekday).toBe(2);
  });

  it('round-trips every minute of a day', () => {
    for (let minutes = 0; minutes < 1440; minutes += 7) {
      expect(utcToIst(istToUtc(MONDAY, minutes))).toMatchObject({ date: MONDAY, minutes });
    }
  });

  it('computes today and date arithmetic in IST', () => {
    expect(todayInIst(new Date('2027-01-04T19:00:00.000Z'))).toBe('2027-01-05');
    expect(addDaysToDate('2027-01-31', 1)).toBe('2027-02-01');
  });
});
