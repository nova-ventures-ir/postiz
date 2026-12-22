import {
  embedAppearance,
  embedAppearanceCookies,
  embedBrandPrimaryVars,
  embedColorChannels,
  embedSignInPage,
  parseEmbedColor,
} from './embed.sso';

describe('embed brand primary', () => {
  it('accepts hex and rgb colors and rejects css injection', () => {
    expect(parseEmbedColor(' #3379FB ')).toBe('#3379fb');
    expect(parseEmbedColor('rgb(51, 121, 251)')).toBe('rgb(51, 121, 251)');
    expect(parseEmbedColor('%233379fb')).toBe('#3379fb');
    expect(parseEmbedColor('red')).toBeUndefined();
    expect(parseEmbedColor('#3379fb; background: url(javascript:alert(1))')).toBeUndefined();
  });

  it('maps brand primary onto Postiz accent tokens', () => {
    expect(
      embedBrandPrimaryVars({
        primary: '#3379fb',
        primaryShade: '#2a5fc4',
        primaryTint: '#5a8cff',
        theme: 'light',
      })
    ).toEqual({
      '--new-btn-primary': '#3379fb',
      '--new-btn-primary-shade': '#2a5fc4',
      '--new-btn-primary-tint': '#5a8cff',
      '--color-forth': '#3379fb',
      '--color-seventh': '#5a8cff',
      '--new-textItemFocused': '#2a5fc4',
      '--new-boxFocused': 'color-mix(in srgb, #3379fb 14%, white)',
    });
  });

  it('falls shade and tint back to primary', () => {
    expect(embedAppearance({ primary: '#e86a14' })).toEqual({
      lang: undefined,
      theme: undefined,
      calendar: undefined,
      primary: '#e86a14',
      primaryShade: '#e86a14',
      primaryTint: '#e86a14',
    });
  });

  it('puts validated colors on the sign-in form and cookies', () => {
    const page = embedSignInPage({
      token: 'token',
      org: 'org',
      redirect: '/launches',
      primary: '#3379fb',
      primaryShade: '#2a5fc4',
      primaryTint: 'javascript:alert(1)',
    });
    expect(page).toContain('name="primary" value="#3379fb"');
    expect(page).toContain('name="primaryShade" value="#2a5fc4"');
    expect(page).toContain('name="primaryTint" value="#3379fb"');
    expect(page).not.toContain('javascript:alert(1)');

    const cookies = embedAppearanceCookies({
      frontendUrl: 'http://localhost:4007',
      primary: '#3379fb',
      primaryShade: '#2a5fc4',
      primaryTint: '#5a8cff',
      secured: false,
    });
    expect(cookies.some((cookie) => cookie.startsWith('embedPrimary=%233379fb'))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith('embedPrimaryShade=%232a5fc4'))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith('embedPrimaryTint=%235a8cff'))).toBe(true);
  });

  it('reads rgb channels from a brand hex', () => {
    expect(embedColorChannels('#3379fb')).toEqual([51, 121, 251]);
  });
});
