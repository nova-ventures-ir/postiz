import { assignRotationSlots } from './rotation.preview';

const pool = [
  { id: 'a', position: 0, content: 'one' },
  { id: 'b', position: 1, content: 'two' },
  { id: 'c', position: 2, content: 'three' },
];

describe('assignRotationSlots', () => {
  it('starts after the last posted item and wraps', () => {
    const assigned = assignRotationSlots(
      pool,
      'b',
      [
        new Date('2026-03-16T10:00:00.000Z'),
        new Date('2026-03-18T10:00:00.000Z'),
        new Date('2026-03-20T10:00:00.000Z'),
      ],
      new Date('2026-03-16T00:00:00.000Z'),
      new Date('2026-03-21T00:00:00.000Z')
    );
    expect(assigned.map((row) => row.item.id)).toEqual(['c', 'a', 'b']);
  });

  it('advances the pool for slots before the visible range', () => {
    const assigned = assignRotationSlots(
      pool,
      null,
      [
        new Date('2026-03-16T10:00:00.000Z'),
        new Date('2026-03-18T10:00:00.000Z'),
        new Date('2026-03-23T10:00:00.000Z'),
      ],
      new Date('2026-03-22T00:00:00.000Z'),
      new Date('2026-03-28T00:00:00.000Z')
    );
    expect(assigned.map((row) => row.item.id)).toEqual(['c']);
    expect(assigned[0].slot.toISOString()).toBe('2026-03-23T10:00:00.000Z');
  });

  it('returns nothing for an empty pool', () => {
    expect(
      assignRotationSlots(
        [],
        null,
        [new Date('2026-03-16T10:00:00.000Z')],
        new Date('2026-03-16T00:00:00.000Z'),
        new Date('2026-03-17T00:00:00.000Z')
      )
    ).toEqual([]);
  });
});
