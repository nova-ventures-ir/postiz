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

export function embedAppearance(input: {
  lang?: string | null;
  theme?: string | null;
  calendar?: string | null;
}): { lang?: 'fa' | 'en'; theme?: 'dark' | 'light'; calendar?: 'gregory' | 'jalali' } {
  const lang = input.lang === 'fa' || input.lang === 'en' ? input.lang : undefined;
  const theme = input.theme === 'dark' || input.theme === 'light' ? input.theme : undefined;
  const calendar =
    input.calendar === 'gregory' || input.calendar === 'jalali' ? input.calendar : undefined;
  return { lang, theme, calendar };
}

export function embedSignInPage(fields: {
  token: string;
  org: string;
  redirect: string;
  lang?: string | null;
  theme?: string | null;
  calendar?: string | null;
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
  secured?: boolean;
}): string[] {
  const { lang, theme, calendar } = embedAppearance(input);
  const domain = getCookieUrlFromDomain(input.frontendUrl);
  const secure = input.secured === false ? '' : '; Secure; SameSite=None; Partitioned';
  const cookies: string[] = [];
  if (lang) cookies.push(`i18next=${lang}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`);
  if (theme) cookies.push(`mode=${theme}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`);
  if (calendar) {
    cookies.push(`calendar=${calendar}; Path=/; Domain=${domain}; Max-Age=${YEAR_SECONDS}${secure}`);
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
