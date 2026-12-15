import * as jalaali from 'jalaali-js';

export type CalendarSystem = 'gregory' | 'jalali';
export type CalendarSpan = 'day' | 'week' | 'month';

export type CivilDate = {
  year: number;
  month: number;
  day: number;
};

export function parseCalendarSystem(value?: string | null): CalendarSystem {
  return value === 'jalali' ? 'jalali' : 'gregory';
}

export function civilKey(date: CivilDate): string {
  const month = String(date.month).padStart(2, '0');
  const day = String(date.day).padStart(2, '0');
  return `${date.year}-${month}-${day}`;
}

export function addDays(date: CivilDate, days: number): CivilDate {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

/** 0 is Sunday, 6 is Saturday. */
export function weekday(date: CivilDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

function shiftMonth(year: number, month: number, delta: number) {
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  return { year: nextYear, month: index - nextYear * 12 + 1 };
}

function gregoryMonthLength(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function toJalali(date: CivilDate) {
  return jalaali.toJalaali(date.year, date.month, date.day);
}

export function fromJalali(year: number, month: number, day: number): CivilDate {
  const gregorian = jalaali.toGregorian(year, month, day);
  return { year: gregorian.gy, month: gregorian.gm, day: gregorian.gd };
}

export function startOfMonth(system: CalendarSystem, date: CivilDate): CivilDate {
  if (system === 'gregory') return { year: date.year, month: date.month, day: 1 };
  const jalali = toJalali(date);
  return fromJalali(jalali.jy, jalali.jm, 1);
}

export function endOfMonth(system: CalendarSystem, date: CivilDate): CivilDate {
  if (system === 'gregory') {
    return {
      year: date.year,
      month: date.month,
      day: gregoryMonthLength(date.year, date.month),
    };
  }
  const jalali = toJalali(date);
  return fromJalali(jalali.jy, jalali.jm, jalaali.jalaaliMonthLength(jalali.jy, jalali.jm));
}

export function startOfWeek(system: CalendarSystem, date: CivilDate): CivilDate {
  const day = weekday(date);
  if (system === 'jalali') return addDays(date, -((day + 1) % 7));
  const iso = day === 0 ? 7 : day;
  return addDays(date, 1 - iso);
}

export function endOfWeek(system: CalendarSystem, date: CivilDate): CivilDate {
  return addDays(startOfWeek(system, date), 6);
}

export function addMonths(system: CalendarSystem, date: CivilDate, delta: number): CivilDate {
  if (system === 'gregory') {
    const next = shiftMonth(date.year, date.month, delta);
    const length = gregoryMonthLength(next.year, next.month);
    return { ...next, day: Math.min(date.day, length) };
  }
  const jalali = toJalali(date);
  const next = shiftMonth(jalali.jy, jalali.jm, delta);
  const length = jalaali.jalaaliMonthLength(next.year, next.month);
  return fromJalali(next.year, next.month, Math.min(jalali.jd, length));
}

export function calendarRange(
  system: CalendarSystem,
  span: CalendarSpan,
  date: CivilDate
): { start: CivilDate; end: CivilDate } {
  if (span === 'day') return { start: date, end: date };
  if (span === 'week') return { start: startOfWeek(system, date), end: endOfWeek(system, date) };
  return { start: startOfMonth(system, date), end: endOfMonth(system, date) };
}

export function shiftDate(
  system: CalendarSystem,
  span: CalendarSpan,
  date: CivilDate,
  delta: number
): CivilDate {
  if (span === 'day') return addDays(date, delta);
  if (span === 'week') return addDays(date, delta * 7);
  return addMonths(system, date, delta);
}

export type MonthCell = { date: CivilDate; outside: boolean };

export function monthGrid(
  system: CalendarSystem,
  date: CivilDate
): { weekdays: number[]; cells: MonthCell[] } {
  const monthStart = startOfMonth(system, date);
  const gridStart = startOfWeek(system, monthStart);
  const current = system === 'jalali' ? toJalali(date) : { jy: date.year, jm: date.month };
  const cells: MonthCell[] = [];
  for (let index = 0; index < 42; index++) {
    const day = addDays(gridStart, index);
    const parts = system === 'jalali' ? toJalali(day) : { jy: day.year, jm: day.month };
    cells.push({
      date: day,
      outside: parts.jy !== current.jy || parts.jm !== current.jm,
    });
  }
  return {
    weekdays: system === 'jalali' ? [6, 0, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 0],
    cells,
  };
}

export const JALALI_MONTHS_FA = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

export const JALALI_MONTHS_EN = [
  'Farvardin',
  'Ordibehesht',
  'Khordad',
  'Tir',
  'Mordad',
  'Shahrivar',
  'Mehr',
  'Aban',
  'Azar',
  'Dey',
  'Bahman',
  'Esfand',
];

export function jalaliMonthName(month: number, language?: string) {
  const names = language?.startsWith('fa') ? JALALI_MONTHS_FA : JALALI_MONTHS_EN;
  return names[month - 1];
}
