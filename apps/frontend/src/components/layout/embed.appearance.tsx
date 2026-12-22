'use client';

import {
  CALENDAR_COOKIE,
  calendarEmitter,
} from '@gitroom/frontend/components/layout/calendar.system';
import { modeEmitter } from '@gitroom/frontend/components/layout/mode.component';
import {
  cookieName,
  languages,
  rtlLanguages,
} from '@gitroom/react/translation/i18n.config';
import {
  embedBrandPrimary,
  embedBrandPrimaryVars,
} from '@gitroom/helpers/embed/embed.sso';
import i18next from 'i18next';
import { useEffect, useState } from 'react';

const PANEL_SOURCE = 'nova-panel';

function hasEmbeddedCookie() {
  return document.cookie.split(';').some((part) => part.trim().startsWith('embedded=1'));
}

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/`;
}

function applyBrandPrimary(input: {
  theme?: string;
  primary?: string;
  primaryShade?: string;
  primaryTint?: string;
}) {
  const theme =
    input.theme === 'light' || input.theme === 'dark'
      ? input.theme
      : document.body.classList.contains('light')
        ? 'light'
        : 'dark';
  const colors = embedBrandPrimary(input);
  const vars = embedBrandPrimaryVars({ ...colors, theme });
  if (!vars || !colors.primary) return;
  writeCookie('embedPrimary', encodeURIComponent(colors.primary));
  if (colors.primaryShade) {
    writeCookie('embedPrimaryShade', encodeURIComponent(colors.primaryShade));
  }
  if (colors.primaryTint) {
    writeCookie('embedPrimaryTint', encodeURIComponent(colors.primaryTint));
  }
  for (const [name, value] of Object.entries(vars)) {
    document.body.style.setProperty(name, value);
  }
  if (theme !== 'light') {
    document.body.style.removeProperty('--new-textItemFocused');
    document.body.style.removeProperty('--new-boxFocused');
  }
}

export function applyEmbedAppearance(input: {
  lang?: string;
  theme?: string;
  calendar?: string;
  primary?: string;
  primaryShade?: string;
  primaryTint?: string;
}) {
  if (input.lang && languages.includes(input.lang)) {
    writeCookie(cookieName, input.lang);
    void i18next.changeLanguage(input.lang);
    const dir = rtlLanguages.includes(input.lang) ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', input.lang);
  }
  if (input.theme === 'dark' || input.theme === 'light') {
    writeCookie('mode', input.theme);
    document.body.classList.remove('dark', 'light');
    document.body.classList.add(input.theme);
    modeEmitter.emit('mode', input.theme);
  }
  if (input.calendar === 'gregory' || input.calendar === 'jalali') {
    writeCookie(CALENDAR_COOKIE, input.calendar);
    calendarEmitter.emit('calendar', input.calendar);
  }
  applyBrandPrimary(input);
}

export function EmbedAppearance(): null {
  useEffect(() => {
    if (window.parent === window || !hasEmbeddedCookie()) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const data = event.data as {
        source?: string;
        type?: string;
        lang?: string;
        theme?: string;
        calendar?: string;
        primary?: string;
        primaryShade?: string;
        primaryTint?: string;
      } | null;
      if (data?.source !== PANEL_SOURCE || data.type !== 'appearance') return;
      applyEmbedAppearance(data);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  return null;
}

export function useEmbedded() {
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    setEmbedded(window.parent !== window && hasEmbeddedCookie());
  }, []);
  return embedded;
}
