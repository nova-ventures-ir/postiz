import { getCookieUrlFromDomain } from '../subdomain/subdomain.management';

export const EMBED_REDIRECT_PATH = '/launches';

const YEAR_SECONDS = 60 * 60 * 24 * 365;

export function embedRedirectPath(_value?: string | null): string {
  return EMBED_REDIRECT_PATH;
}

export function escapeEmbedHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COLOR =
  /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})(?:\s*[,/]\s*(?:0|1|0?\.\d+|\d{1,3}%))?\s*\)$/i;

export type EmbedBrandPrimary = {
  primary?: string;
  primaryShade?: string;
  primaryTint?: string;
};

export function parseEmbedColor(value?: string | null): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  let color = raw;
  if (raw.includes('%')) {
    try {
      color = decodeURIComponent(raw).trim();
    } catch {
      return undefined;
    }
  }
  if (HEX_COLOR.test(color)) return color.toLowerCase();
  const rgb = color.match(RGB_COLOR);
  if (!rgb) return undefined;
  const channels = rgb.slice(1, 4).map(Number);
  if (channels.some((channel) => channel > 255)) return undefined;
  return `rgb(${channels.join(', ')})`;
}

export function embedColorChannels(
  value?: string | null
): [number, number, number] | undefined {
  const color = parseEmbedColor(value);
  if (!color) return undefined;
  if (color.startsWith('rgb(')) {
    const channels = color
      .slice(4, -1)
      .split(',')
      .map((part) => Number(part.trim()));
    return [channels[0], channels[1], channels[2]];
  }
  const hex = color.slice(1);
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((part) => part + part)
          .join('')
      : hex.slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

export function embedBrandPrimary(input: {
  primary?: string | null;
  primaryShade?: string | null;
  primaryTint?: string | null;
}): EmbedBrandPrimary {
  const primary = parseEmbedColor(input.primary);
  if (!primary) return {};
  return {
    primary,
    primaryShade: parseEmbedColor(input.primaryShade) || primary,
    primaryTint: parseEmbedColor(input.primaryTint) || primary,
  };
}

export function embedBrandPrimaryVars(
  input: {
    primary?: string | null;
    primaryShade?: string | null;
    primaryTint?: string | null;
    theme?: string | null;
  }
): Record<string, string> | undefined {
  const colors = embedBrandPrimary(input);
  if (!colors.primary || !colors.primaryShade || !colors.primaryTint) return undefined;
  const vars: Record<string, string> = {
    '--new-btn-primary': colors.primary,
    '--new-btn-primary-shade': colors.primaryShade,
    '--new-btn-primary-tint': colors.primaryTint,
    '--color-forth': colors.primary,
    '--color-seventh': colors.primaryTint,
  };
  if (input.theme === 'light') {
    vars['--new-textItemFocused'] = colors.primaryShade;
    vars['--new-boxFocused'] = `color-mix(in srgb, ${colors.primary} 14%, white)`;
  }
  return vars;
}

export function embedAppearance(input: {
  lang?: string | null;
  theme?: string | null;
  calendar?: string | null;
  primary?: string | null;
  primaryShade?: string | null;
  primaryTint?: string | null;
}): {
  lang?: 'fa' | 'en';
  theme?: 'dark' | 'light';
  calendar?: 'gregory' | 'jalali';
} & EmbedBrandPrimary {
  const lang = input.lang === 'fa' || input.lang === 'en' ? input.lang : undefined;
  const theme = input.theme === 'dark' || input.theme === 'light' ? input.theme : undefined;
  const calendar =
    input.calendar === 'gregory' || input.calendar === 'jalali' ? input.calendar : undefined;
  return { lang, theme, calendar, ...embedBrandPrimary(input) };
}

export function embedSignInPage(fields: {
  token: string;
  org: string;
  redirect: string;
  lang?: string | null;
  theme?: string | null;
  calendar?: string | null;
  primary?: string | null;
  primaryShade?: string | null;
  primaryTint?: string | null;
}): string {
  const token = escapeEmbedHtml(fields.token);
  const org = escapeEmbedHtml(fields.org);
  const redirect = escapeEmbedHtml(embedRedirectPath(fields.redirect));
  const appearance = embedAppearance(fields);
  const lang = appearance.lang ? `<input type="hidden" name="lang" value="${appearance.lang}">` : '';
  const theme = appearance.theme ? `<input type="hidden" name="theme" value="${appearance.theme}">` : '';
  const calendar = appearance.calendar
    ? `<input type="hidden" name="calendar" value="${appearance.calendar}">`
    : '';
  const primary = appearance.primary
    ? `<input type="hidden" name="primary" value="${escapeEmbedHtml(appearance.primary)}">`
    : '';
  const primaryShade = appearance.primaryShade
    ? `<input type="hidden" name="primaryShade" value="${escapeEmbedHtml(appearance.primaryShade)}">`
    : '';
  const primaryTint = appearance.primaryTint
    ? `<input type="hidden" name="primaryTint" value="${escapeEmbedHtml(appearance.primaryTint)}">`
    : '';
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Signing in</title>
</head>
<body>
<form method="post" action="/embed/sso">
<input type="hidden" name="token" value="${token}">
<input type="hidden" name="org" value="${org}">
<input type="hidden" name="redirect" value="${redirect}">
${lang}
${theme}
${calendar}
${primary}
${primaryShade}
${primaryTint}
</form>
<script>document.forms[0].submit()</script>
</body>
</html>`;
}

export function embedAppearanceCookies(input: {
  frontendUrl: string;
  lang?: string | null;
  theme?: string | null;
  calendar?: string | null;
  primary?: string | null;
  primaryShade?: string | null;
  primaryTint?: string | null;
  secured?: boolean;
}): string[] {
  const { lang, theme, calendar, primary, primaryShade, primaryTint } = embedAppearance(input);
  const domain = getCookieUrlFromDomain(input.frontendUrl);
  const secure = input.secured === false ? '' : '; Secure; SameSite=None; Partitioned';
  const cookies: string[] = [];
  if (lang) cookies.push(`i18next=${lang}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`);
  if (theme) cookies.push(`mode=${theme}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`);
  if (calendar) {
    cookies.push(`calendar=${calendar}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`);
  }
  if (primary) {
    cookies.push(
      `embedPrimary=${encodeURIComponent(primary)}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`
    );
  }
  if (primaryShade) {
    cookies.push(
      `embedPrimaryShade=${encodeURIComponent(primaryShade)}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`
    );
  }
  if (primaryTint) {
    cookies.push(
      `embedPrimaryTint=${encodeURIComponent(primaryTint)}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`
    );
  }
  return cookies;
}

export function embedSessionCookies(input: {
  frontendUrl: string;
  jwt: string;
  organizationId: string;
  secured?: boolean;
}): string[] {
  const domain = getCookieUrlFromDomain(input.frontendUrl);
  const base = `Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}`;
  // NOT_SECURED local dev reads auth from document.cookie and sends it as a
  // header. An HttpOnly cookie never reaches that header, so the calendar
  // loads and is immediately signed out.
  const common =
    input.secured === false
      ? base
      : `${base}; Secure; SameSite=None; Partitioned`;
  const httpOnly = input.secured === false ? '' : '; HttpOnly';
  return [
    `auth=${input.jwt}; ${common}${httpOnly}`,
    `showorg=${input.organizationId}; ${common}${httpOnly}`,
    `embedded=1; ${common}`,
  ];
}

export function embedEndedPage(): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Social</title>
</head>
<body>
<p>This social session ended. Open Social again from the panel.</p>
</body>
</html>`;
}
