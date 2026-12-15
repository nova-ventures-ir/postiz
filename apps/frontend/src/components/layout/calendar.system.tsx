'use client';

import {
  CalendarSpan,
  CalendarSystem,
  CivilDate,
  JALALI_MONTHS_EN,
  JALALI_MONTHS_FA,
  calendarRange,
  civilKey,
  monthGrid,
  parseCalendarSystem,
  shiftDate,
  toJalali,
} from '@gitroom/helpers/calendar/calendar.system';
import { isUSCitizen } from '@gitroom/frontend/components/launches/helpers/isuscitizen.utils';
import { newDayjs } from '@gitroom/frontend/components/layout/set.timezone';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { Dayjs } from 'dayjs';
import EventEmitter from 'events';
import i18next from 'i18next';
import { FC, useEffect, useState } from 'react';

export const calendarEmitter = new EventEmitter();
export const CALENDAR_COOKIE = 'calendar';

export type DatePreset =
  | 'monthYear'
  | 'weekdayDate'
  | 'weekdayDateShort'
  | 'shortDate'
  | 'longDate'
  | 'dateTime'
  | 'dateTimeSeconds'
  | 'shortDateTime'
  | 'pickerDay'
  | 'pickerMonth'
  | 'monthDay'
  | 'monthDayYear'
  | 'longMonthDate'
  | 'dayMonthYear'
  | 'preview'
  | 'comment'
  | 'dayMonthTime'
  | 'chartDay'
  | 'numericDate'
  | 'dayMonthYearSpaced';

const GREGORY_FORMAT: Record<DatePreset, string> = {
  monthYear: 'MMMM YYYY',
  weekdayDate: 'dddd (L)',
  weekdayDateShort: 'ddd (L)',
  shortDate: 'L',
  longDate: 'dddd, D MMMM YYYY',
  dateTime: 'DD/MM/YYYY HH:mm',
  dateTimeSeconds: 'DD/MM/YYYY HH:mm:ss',
  shortDateTime: 'D MMM, HH:mm',
  pickerDay: 'ddd, D MMMM',
  pickerMonth: 'MMMM, YYYY',
  monthDay: 'MMM D',
  monthDayYear: 'MMM D, YYYY',
  longMonthDate: 'MMMM D, YYYY',
  dayMonthYear: 'D MMM, YYYY',
  preview: 'MMMM D, YYYY h:mm A',
  comment: 'MMM D, YYYY HH:mm',
  dayMonthTime: 'D MMM, YYYY HH:mm',
  chartDay: 'ddd, MMM D, YYYY',
  numericDate: 'DD/MM/YYYY',
  dayMonthYearSpaced: 'DD MMM YYYY',
};

const US_FORMAT: Partial<Record<DatePreset, string>> = {
  longDate: 'dddd, MMMM D, YYYY',
  dateTime: 'MM/DD/YYYY hh:mm A',
  shortDateTime: 'MMM D, h:mm A',
  numericDate: 'MM/DD/YYYY',
};

export function readCalendarSystem(): CalendarSystem {
  if (typeof document === 'undefined') return 'gregory';
  const item = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${CALENDAR_COOKIE}=`));
  return parseCalendarSystem(item?.slice(CALENDAR_COOKIE.length + 1));
}

export function setCalendarSystem(system: CalendarSystem) {
  document.cookie = `${CALENDAR_COOKIE}=${system}; path=/; max-age=31536000`;
  calendarEmitter.emit('calendar', system);
}

export function useCalendarSystem() {
  const [system, setSystem] = useState<CalendarSystem>('gregory');
  useEffect(() => {
    setSystem(readCalendarSystem());
    const onChange = (value: CalendarSystem) => setSystem(value);
    calendarEmitter.on('calendar', onChange);
    return () => {
      calendarEmitter.off('calendar', onChange);
    };
  }, []);
  return system;
}

export const CalendarSystemComponent: FC = () => {
  const system = useCalendarSystem();
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => setCalendarSystem(system === 'jalali' ? 'gregory' : 'jalali')}
      className="select-none cursor-pointer text-[13px] font-[600] bg-transparent border-0 p-0 text-inherit"
    >
      {system === 'jalali'
        ? t('calendar_shamsi', 'Shamsi')
        : t('calendar_gregorian', 'Gregorian')}
    </button>
  );
};

export function civilOf(date: Dayjs): CivilDate {
  return { year: date.year(), month: date.month() + 1, day: date.date() };
}

export function dayjsFromCivil(date: CivilDate, time = '00:00:00') {
  return newDayjs(`${civilKey(date)} ${time}`);
}

function spanOf(display: string): CalendarSpan {
  if (display === 'month') return 'month';
  if (display === 'day' || display === 'list') return 'day';
  return 'week';
}

export function calendarRangeOf(
  display: string,
  reference?: Dayjs | string,
  system: CalendarSystem = readCalendarSystem()
) {
  const date =
    reference === undefined
      ? newDayjs()
      : typeof reference === 'string'
      ? newDayjs(reference)
      : reference;
  const range = calendarRange(system, spanOf(display), civilOf(date));
  return { startDate: civilKey(range.start), endDate: civilKey(range.end) };
}

export function shiftCalendarDate(
  display: string,
  reference: Dayjs,
  delta: number,
  system: CalendarSystem = readCalendarSystem()
) {
  const shifted = shiftDate(system, spanOf(display), civilOf(reference), delta);
  return dayjsFromCivil(shifted, reference.format('HH:mm:ss'));
}

export function calendarMonth(reference: Dayjs, system: CalendarSystem = readCalendarSystem()) {
  const grid = monthGrid(system, civilOf(reference));
  return {
    weekdays: grid.weekdays,
    cells: grid.cells.map((cell) => ({
      outside: cell.outside,
      date: dayjsFromCivil(cell.date),
    })),
  };
}

export function calendarDayNumber(date: Dayjs, system: CalendarSystem = readCalendarSystem()) {
  if (system === 'gregory') return String(date.date());
  return String(toJalali(civilOf(date)).jd);
}

function clock(date: Dayjs, seconds = false) {
  if (isUSCitizen()) return date.format(seconds ? 'h:mm:ss A' : 'h:mm A');
  return date.format(seconds ? 'HH:mm:ss' : 'HH:mm');
}

function formatJalali(date: Dayjs, preset: DatePreset) {
  const jalali = toJalali(civilOf(date));
  const language = i18next.resolvedLanguage || 'en';
  const months = language.startsWith('fa') ? JALALI_MONTHS_FA : JALALI_MONTHS_EN;
  const month = months[jalali.jm - 1];
  const numeric = `${jalali.jy}/${String(jalali.jm).padStart(2, '0')}/${String(jalali.jd).padStart(2, '0')}`;
  const weekday = date.format('dddd');
  const weekdayShort = date.format('ddd');
  switch (preset) {
    case 'monthYear':
    case 'pickerMonth':
      return `${month} ${jalali.jy}`;
    case 'weekdayDate':
      return `${weekday} (${numeric})`;
    case 'weekdayDateShort':
      return `${weekdayShort} (${numeric})`;
    case 'shortDate':
    case 'numericDate':
      return numeric;
    case 'longDate':
      return `${weekday}, ${jalali.jd} ${month} ${jalali.jy}`;
    case 'dateTime':
      return `${numeric} ${clock(date)}`;
    case 'dateTimeSeconds':
      return `${numeric} ${clock(date, true)}`;
    case 'shortDateTime':
    case 'pickerDay':
      return preset === 'pickerDay'
        ? `${weekdayShort}, ${jalali.jd} ${month}`
        : `${jalali.jd} ${month}, ${clock(date)}`;
    case 'monthDay':
      return `${jalali.jd} ${month}`;
    case 'monthDayYear':
    case 'longMonthDate':
    case 'dayMonthYear':
    case 'dayMonthYearSpaced':
      return `${jalali.jd} ${month} ${jalali.jy}`;
    case 'preview':
      return `${jalali.jd} ${month} ${jalali.jy} ${date.format('h:mm A')}`;
    case 'comment':
    case 'dayMonthTime':
      return `${jalali.jd} ${month} ${jalali.jy} ${date.format('HH:mm')}`;
    case 'chartDay':
      return `${weekdayShort}, ${jalali.jd} ${month} ${jalali.jy}`;
  }
}

export function formatCalendar(
  date: Dayjs,
  preset: DatePreset,
  system: CalendarSystem = readCalendarSystem()
) {
  if (system === 'jalali') return formatJalali(date, preset);
  const format = (isUSCitizen() && US_FORMAT[preset]) || GREGORY_FORMAT[preset];
  return date.format(format);
}

export function sameCalendarDay(left: Dayjs, right: Dayjs) {
  return civilKey(civilOf(left)) === civilKey(civilOf(right));
}
