'use client';

import { FC } from 'react';
import {
  formatCalendar,
  useCalendarSystem,
} from '@gitroom/frontend/components/layout/calendar.system';
import { fromUtc } from '@gitroom/frontend/components/layout/set.timezone';

export const RenderPreviewDate: FC<{ date: string }> = ({ date }) => {
  const system = useCalendarSystem();
  return <>{formatCalendar(fromUtc(date), 'preview', system)}</>;
};
