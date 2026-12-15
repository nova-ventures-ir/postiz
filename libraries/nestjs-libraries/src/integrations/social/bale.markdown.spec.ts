import { baleUsername, forwardedChat, toBaleMarkdown } from './bale.provider';

describe('toBaleMarkdown', () => {
  it('wraps bold in spaced markers', () => {
    expect(toBaleMarkdown('<p>Hello <strong>bold</strong> there</p>')).toBe(
      'Hello **bold** there'
    );
    expect(toBaleMarkdown('<p><strong>bold</strong></p>')).toBe(' **bold** ');
  });

  it('wraps italic in spaced markers', () => {
    expect(toBaleMarkdown('<p><em>italic</em></p>')).toBe(' __italic__ ');
    expect(
      toBaleMarkdown('<p>Hello <strong>bold</strong> and <em>italic</em></p>')
    ).toBe('Hello **bold** and __italic__ ');
  });

  it('turns links into markdown and drops formatting inside them', () => {
    expect(
      toBaleMarkdown('<p>See <a href="https://docs.bale.ai">docs</a></p>')
    ).toBe('See [docs](https://docs.bale.ai)');
    expect(
      toBaleMarkdown(
        '<p><a href="https://bale.ai"><strong>docs</strong></a></p>'
      )
    ).toBe('[docs](https://bale.ai)');
  });

  it('keeps paragraph breaks and drops underline', () => {
    expect(toBaleMarkdown('<p>one</p><p>two</p>')).toBe('one\ntwo');
    expect(toBaleMarkdown('<p><u>under</u> line</p>')).toBe('under line');
  });

  it('turns a heading into bold and list items into lines', () => {
    expect(toBaleMarkdown('<h1>Title</h1><p>Body</p>')).toBe(
      ' **Title** \nBody'
    );
    expect(
      toBaleMarkdown('<ul><li><p>one</p></li><li><p>two</p></li></ul>')
    ).toBe('one\ntwo');
  });

  it('decodes html entities', () => {
    expect(toBaleMarkdown('<p>a &amp; b</p>')).toBe('a & b');
  });
});

describe('baleUsername', () => {
  it('reads a public username from the forms a person pastes', () => {
    expect(baleUsername('@NovaChannelTest')).toBe('NovaChannelTest');
    expect(baleUsername('novachanneltest')).toBe('novachanneltest');
    expect(baleUsername('https://ble.ir/novachanneltest')).toBe(
      'novachanneltest'
    );
    expect(baleUsername('ble.ir/novachanneltest/12/1700000000')).toBe(
      'novachanneltest'
    );
  });

  it('rejects links that are not a public chat', () => {
    expect(baleUsername('https://ble.ir/join/abc')).toBeNull();
    expect(baleUsername('https://web.bale.ai/chat?uid=1')).toBeNull();
    expect(baleUsername('@ab')).toBeNull();
    expect(baleUsername('')).toBeNull();
  });
});

describe('forwardedChat', () => {
  const now = Math.floor(Date.now() / 1000);

  it('uses the newest channel or group forward', () => {
    expect(
      forwardedChat([
        {
          message: {
            date: now - 10,
            forward_from_chat: { id: 1, type: 'channel' },
          },
        },
        {
          message: {
            date: now - 5,
            forward_from_chat: { id: 2, type: 'group' },
          },
        },
      ])
    ).toBe(2);
  });

  it('ignores a private message and a stale forward', () => {
    expect(
      forwardedChat([
        { message: { date: now - 5, text: 'hello' } } as any,
        {
          message: {
            date: now - 1000,
            forward_from_chat: { id: 9, type: 'channel' },
          },
        },
      ])
    ).toBeUndefined();
  });
});
