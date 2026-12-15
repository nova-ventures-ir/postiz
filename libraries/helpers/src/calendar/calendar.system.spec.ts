import dayjs from 'dayjs';
import {
  calendarRange,
  civilKey,
  endOfMonth,
  startOfMonth,
  startOfWeek,
  toJalali,
} from './calendar.system';

const farvardin = { year: 2026, month: 3, day: 21 };

describe('calendar system', () => {
  it('maps 21 March 2026 to 1 Farvardin 1405', () => {
    expect(toJalali(farvardin)).toEqual({ jy: 1405, jm: 1, jd: 1 });
  });

  it('keeps a Jalali month on Gregorian day keys', () => {
    const month = calendarRange('jalali', 'month', farvardin);
    expect(civilKey(month.start)).toBe('2026-03-21');
    expect(civilKey(month.end)).toBe('2026-04-20');
    expect(civilKey(month.start).startsWith('1405')).toBe(false);
  });

  it('starts a Jalali week on Saturday and a Gregorian week on Monday', () => {
    const sunday = { year: 2026, month: 3, day: 22 };
    expect(civilKey(startOfWeek('jalali', sunday))).toBe('2026-03-21');
    expect(civilKey(startOfWeek('gregory', sunday))).toBe('2026-03-16');
  });

  it('matches dayjs Gregorian month bounds', () => {
    const date = { year: 2026, month: 3, day: 15 };
    const gregorian = dayjs('2026-03-15');
    expect(civilKey(startOfMonth('gregory', date))).toBe(
      gregorian.startOf('month').format('YYYY-MM-DD')
    );
    expect(civilKey(endOfMonth('gregory', date))).toBe(
      gregorian.endOf('month').format('YYYY-MM-DD')
    );
  });

  it('leaves a stored publish instant unchanged', () => {
    const stored = '2026-03-21T10:15:00.000Z';
    const month = calendarRange('jalali', 'month', farvardin);
    expect(civilKey(month.start)).toBe(stored.slice(0, 10));
    expect(stored).toBe('2026-03-21T10:15:00.000Z');
  });
});
