import { nextItem, RotationPoolItem } from './rotation.schedule';

export type PreviewItem = RotationPoolItem & {
  content: string;
};

export type AssignedSlot<T extends PreviewItem> = {
  slot: Date;
  item: T;
};

// Walk every upcoming slot so the round-robin stays correct, and keep only
// the slots that fall inside the calendar range.
export function assignRotationSlots<T extends PreviewItem>(
  items: T[],
  lastItemId: string | null,
  slots: Date[],
  rangeStart: Date,
  rangeEnd: Date
): AssignedSlot<T>[] {
  const assigned: AssignedSlot<T>[] = [];
  let cursor = lastItemId;
  for (const slot of slots) {
    const item = nextItem(items, cursor);
    if (!item) {
      break;
    }
    cursor = item.id;
    if (
      slot.getTime() >= rangeStart.getTime() &&
      slot.getTime() <= rangeEnd.getTime()
    ) {
      assigned.push({ slot, item });
    }
  }
  return assigned;
}
