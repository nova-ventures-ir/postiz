import { nextItem, nextSlot, slotsBetween } from './rotation.schedule';

const pool = [
  { id: 'a', position: 0 },
  { id: 'b', position: 1 },
  { id: 'c', position: 2 },
];

describe('nextItem', () => {
  it('returns null for an empty pool', () => {
    expect(nextItem([], null)).toBeNull();
    expect(nextItem([{ id: 'a', position: 0, deletedAt: new Date() }], null)).toBeNull();
  });

  it('starts at the lowest position when nothing has been used', () => {
    expect(nextItem(pool, null)?.id).toBe('a');
  });

  it('walks in position order and wraps', () => {
    expect(nextItem(pool, 'a')?.id).toBe('b');
    expect(nextItem(pool, 'c')?.id).toBe('a');
  });

  it('skips a deleted cursor and wraps when it was the last item', () => {
    const deleted = [
      { id: 'a', position: 0 },
      { id: 'b', position: 1, deletedAt: new Date() },
      { id: 'c', position: 2 },
    ];
    expect(nextItem(deleted, 'b')?.id).toBe('c');
    expect(nextItem(deleted, 'c')?.id).toBe('a');
  });
});

describe('nextSlot', () => {
  it('returns the same weekday when the time is still ahead', () => {
    const slot = nextSlot([1, 3, 5], ['10:00'], 'UTC', new Date('2026-03-16T09:00:00.000Z'));
    expect(slot?.toISOString()).toBe('2026-03-16T10:00:00.000Z');
  });

  it('moves to the next listed weekday when the instant is exactly the slot', () => {
    const slot = nextSlot([1, 3, 5], ['10:00'], 'UTC', new Date('2026-03-16T10:00:00.000Z'));
    expect(slot?.toISOString()).toBe('2026-03-18T10:00:00.000Z');
  });

  it('wraps to next week after the last listed weekday', () => {
    const slot = nextSlot([1, 3, 5], ['10:00'], 'UTC', new Date('2026-03-20T11:00:00.000Z'));
    expect(slot?.toISOString()).toBe('2026-03-23T10:00:00.000Z');
  });

  it('reads the clock in the rotation timezone', () => {
    const slot = nextSlot(
      [1],
      ['10:00'],
      'Asia/Tehran',
      new Date('2026-03-16T06:29:00.000Z')
    );
    expect(slot?.toISOString()).toBe('2026-03-16T06:30:00.000Z');
  });

  it('returns null when the schedule cannot be read', () => {
    expect(nextSlot([], ['10:00'], 'UTC', new Date('2026-03-16T09:00:00.000Z'))).toBeNull();
    expect(nextSlot([1], ['25:00'], 'UTC', new Date('2026-03-16T09:00:00.000Z'))).toBeNull();
    expect(nextSlot([1], [], 'UTC', new Date('2026-03-16T09:00:00.000Z'))).toBeNull();
  });

  it('picks the next clock time on the same day before the next weekday', () => {
    const sameDay = nextSlot(
      [1, 3],
      ['18:00', '10:00'],
      'UTC',
      new Date('2026-03-16T10:00:00.000Z')
    );
    expect(sameDay?.toISOString()).toBe('2026-03-16T18:00:00.000Z');
    const nextDay = nextSlot(
      [1, 3],
      ['18:00', '10:00'],
      'UTC',
      new Date('2026-03-16T18:00:00.000Z')
    );
    expect(nextDay?.toISOString()).toBe('2026-03-18T10:00:00.000Z');
  });
});

describe('slotsBetween', () => {
  it('lists every slot after the start and through the end', () => {
    const slots = slotsBetween(
      [1, 3],
      ['18:00', '10:00'],
      'UTC',
      new Date('2026-03-16T09:00:00.000Z'),
      new Date('2026-03-18T10:00:00.000Z')
    );
    expect(slots.map((slot) => slot.toISOString())).toEqual([
      '2026-03-16T10:00:00.000Z',
      '2026-03-16T18:00:00.000Z',
      '2026-03-18T10:00:00.000Z',
    ]);
  });

  it('returns nothing when the range has already ended', () => {
    expect(
      slotsBetween(
        [1],
        ['10:00'],
        'UTC',
        new Date('2026-03-16T11:00:00.000Z'),
        new Date('2026-03-16T10:00:00.000Z')
      )
    ).toEqual([]);
  });
});
