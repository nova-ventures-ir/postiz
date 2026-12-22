import { settingsForProvider } from './rotation.providers';

describe('settingsForProvider', () => {
  it('allows a Bale channel with no extra settings', () => {
    expect(settingsForProvider('bale')).toEqual({ __type: 'bale' });
  });

  it('still rejects a channel that needs a destination', () => {
    expect(settingsForProvider('reddit')).toBeNull();
  });
});
