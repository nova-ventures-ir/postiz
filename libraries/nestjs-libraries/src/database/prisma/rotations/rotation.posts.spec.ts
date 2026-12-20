import { cardsFromRows, parseMessages } from './rotation.posts';

const channel = (id: string) => ({
  id,
  name: id,
  providerIdentifier: 'x',
  picture: null as string | null,
});

describe('cardsFromRows', () => {
  it('keeps one card per group and lists every channel', () => {
    const cards = cardsFromRows(
      [
        {
          id: 'later',
          group: 'g1',
          content: 'second channel',
          image: null,
          publishDate: new Date('2026-01-02'),
          createdAt: new Date('2026-01-02'),
          state: 'PUBLISHED',
          integration: channel('linkedin'),
        },
        {
          id: 'first',
          group: 'g1',
          content: 'hello',
          image: null,
          publishDate: new Date('2026-01-01'),
          createdAt: new Date('2026-01-01'),
          state: 'PUBLISHED',
          integration: channel('x'),
        },
        {
          id: 'other',
          group: 'g2',
          content: 'next',
          image: null,
          publishDate: new Date('2026-01-03'),
          createdAt: new Date('2026-01-03'),
          state: 'QUEUE',
          integration: channel('x'),
        },
      ],
      ['g2', 'g1'],
      new Set(['first'])
    );

    expect(cards.map((card) => card.group)).toEqual(['g2', 'g1']);
    expect(cards[1].id).toBe('first');
    expect(cards[1].content).toBe('hello');
    expect(cards[1].channels.map((row) => row.id)).toEqual(['x', 'linkedin']);
    expect(cards[1].thread).toBe(true);
    expect(cards[0].thread).toBe(false);
  });
});

describe('parseMessages', () => {
  it('reads a stored thread and ignores broken json', () => {
    expect(
      parseMessages(
        JSON.stringify([{ content: 'one', image: null, delay: 0 }, { content: 'two', delay: 5 }])
      )
    ).toEqual([
      { content: 'one', image: null, delay: 0 },
      { content: 'two', image: null, delay: 5 },
    ]);
    expect(parseMessages('nope')).toEqual([]);
  });
});
