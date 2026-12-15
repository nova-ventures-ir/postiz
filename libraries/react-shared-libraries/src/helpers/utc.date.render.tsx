'use client';

import { FC } from 'react';
import {
  DatePreset,
  formatCalendar,
  useCalendarSystem,
} from '@gitroom/frontend/components/layout/calendar.system';
import { fromUtc } from '@gitroom/frontend/components/layout/set.timezone';

const PRESETS: Record<string, DatePreset> = {
  'DD/MM/YYYY': 'numericDate',
  'DD MMM YYYY': 'dayMonthYearSpaced',
};

export const UtcToLocalDateRender: FC<{
  date: string;
  format: string;
}> = (props) => {
  const { date, format } = props;
  const system = useCalendarSystem();
  const value = fromUtc(date);
  const preset = PRESETS[format];
  return <>{preset && system === 'jalali' ? formatCalendar(value, preset, system) : value.format(format)}</>;
};
