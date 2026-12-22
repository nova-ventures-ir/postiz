import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import isoWeek from 'dayjs/plugin/isoWeek';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(isoWeek);

export type RotationPoolItem = {
  id: string;
  position: number;
  deletedAt?: Date | null;
};

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isIanaTimezone(name: string) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

// The next live item after lastItemId in position order. A missing or deleted
// cursor still uses that item's position, then wraps to the first survivor.
export function nextItem<T extends RotationPoolItem>(
  items: T[],
  lastItemId: string | null
): T | null {
  const ordered = [...items].sort((a, b) => a.position - b.position);
  const live = ordered.filter((item) => !item.deletedAt);
  if (!live.length) {
    return null;
  }
  if (!lastItemId) {
    return live[0];
  }
  const last = ordered.find((item) => item.id === lastItemId);
  if (!last) {
    return live[0];
  }
  return live.find((item) => item.position > last.position) ?? live[0];
}

// The soonest weekday+time strictly after `after`, in the rotation timezone.
// Each listed time is checked. Returns null when the days or times cannot be read.
export function nextSlot(
  days: number[],
  times: string[],
  timezoneName: string,
  after: Date
): Date | null {
  const wanted = [
    ...new Set(days.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7)),
  ];
  const clocks = [
    ...new Set(
      times
        .map((time) => timePattern.exec(time.slice(0, 5)))
        .filter((match): match is RegExpExecArray => !!match)
        .map((match) => `${match[1]}:${match[2]}`)
    ),
  ].map((time) => time.split(':').map(Number) as [number, number]);
  if (!wanted.length || !clocks.length) {
    return null;
  }
  const zone = isIanaTimezone(timezoneName) ? timezoneName : 'UTC';
  const start = dayjs(after).tz(zone);
  for (let offset = 0; offset < 8; offset++) {
    const day = start.add(offset, 'day');
    if (!wanted.includes(day.isoWeekday())) {
      continue;
    }
    let soonest: Date | null = null;
    for (const [hour, minute] of clocks) {
      const candidate = day.hour(hour).minute(minute).second(0).millisecond(0);
      if (candidate.toDate().getTime() <= after.getTime()) {
        continue;
      }
      if (!soonest || candidate.toDate().getTime() < soonest.getTime()) {
        soonest = candidate.toDate();
      }
    }
    if (soonest) {
      return soonest;
    }
  }
  return null;
}

const maxListedSlots = 2000;

// Every slot strictly after `after` and at or before `until`.
// The cap keeps a far calendar range from walking an unbounded schedule.
export function slotsBetween(
  days: number[],
  times: string[],
  timezoneName: string,
  after: Date,
  until: Date,
  limit = maxListedSlots
): Date[] {
  if (until.getTime() <= after.getTime() || limit < 1) {
    return [];
  }
  const slots: Date[] = [];
  let cursor = after;
  while (slots.length < limit) {
    const slot = nextSlot(days, times, timezoneName, cursor);
    if (!slot || slot.getTime() > until.getTime()) {
      break;
    }
    slots.push(slot);
    cursor = slot;
  }
  return slots;
}
