import { NextRequest, NextResponse } from 'next/server';
import {
  embedAppearanceCookies,
  embedRedirectPath,
  embedSessionCookies,
  embedSignInPage,
} from '@gitroom/helpers/embed/embed.sso';

const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ended(request: NextRequest) {
  return NextResponse.redirect(new URL('/embed/ended', process.env.FRONTEND_URL || request.url), 303);
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token') || '';
  const org = request.nextUrl.searchParams.get('org') || '';
  const redirect = embedRedirectPath(request.nextUrl.searchParams.get('redirect'));
  const lang = request.nextUrl.searchParams.get('lang');
  const theme = request.nextUrl.searchParams.get('theme');
  const calendar = request.nextUrl.searchParams.get('calendar');
  const primary = request.nextUrl.searchParams.get('primary');
  const primaryShade = request.nextUrl.searchParams.get('primaryShade');
  const primaryTint = request.nextUrl.searchParams.get('primaryTint');
  if (!TOKEN.test(token) || !UUID.test(org)) return ended(request);

  return new NextResponse(
    embedSignInPage({
      token,
      org,
      redirect,
      lang,
      theme,
      calendar,
      primary,
      primaryShade,
      primaryTint,
    }),
    {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      },
    }
  );
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const token = String(form.get('token') || '');
  const org = String(form.get('org') || '');
  const redirect = embedRedirectPath(String(form.get('redirect') || ''));
  const lang = String(form.get('lang') || '');
  const theme = String(form.get('theme') || '');
  const calendar = String(form.get('calendar') || '');
  const primary = String(form.get('primary') || '');
  const primaryShade = String(form.get('primaryShade') || '');
  const primaryTint = String(form.get('primaryTint') || '');
  const backend =
    process.env.BACKEND_INTERNAL_URL || process.env.NEXT_PUBLIC_BACKEND_URL;
  if (!backend || !TOKEN.test(token) || !UUID.test(org)) return ended(request);

  const consumed = await fetch(new URL('/embed/sso/consume', backend), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, organizationId: org }),
    cache: 'no-store',
  });
  if (!consumed.ok) return ended(request);
  const body = (await consumed.json()) as { jwt?: string };
  if (!body.jwt) return ended(request);

  const frontend = process.env.FRONTEND_URL || request.nextUrl.origin;
  const destination = NextResponse.redirect(new URL(redirect, frontend), 303);
  const secured = process.env.NOT_SECURED !== 'true';
  for (const cookie of [
    ...embedSessionCookies({
      frontendUrl: frontend,
      jwt: body.jwt,
      organizationId: org,
      secured,
    }),
    ...embedAppearanceCookies({
      frontendUrl: frontend,
      lang,
      theme,
      calendar,
      primary,
      primaryShade,
      primaryTint,
      secured,
    }),
  ]) {
    destination.headers.append('set-cookie', cookie);
  }
  destination.headers.set('referrer-policy', 'no-referrer');
  destination.headers.set('cache-control', 'no-store');
  return destination;
}
