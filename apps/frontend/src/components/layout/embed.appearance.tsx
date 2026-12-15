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
import i18next from 'i18next';
import { useEffect, useState } from 'react';

const PANEL_SOURCE = 'nova-panel';

function hasEmbeddedCookie() {
  return document.cookie.split(';').some((part) => part.trim().startsWith('embedded=1'));
}

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/`;
}

export function applyEmbedAppearance(lang?: string, theme?: string, calendar?: string) {
  if (lang && languages.includes(lang)) {
    writeCookie(cookieName, lang);
    void i18next.changeLanguage(lang);
    const dir = rtlLanguages.includes(lang) ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', lang);
  }
  if (theme === 'dark' || theme === 'light') {
    writeCookie('mode', theme);
    document.body.classList.remove('dark', 'light');
    document.body.classList.add(theme);
    modeEmitter.emit('mode', theme);
  }
  if (calendar === 'gregory' || calendar === 'jalali') {
    writeCookie(CALENDAR_COOKIE, calendar);
    calendarEmitter.emit('calendar', calendar);
  }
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
      } | null;
      if (data?.source !== PANEL_SOURCE || data.type !== 'appearance') return;
      applyEmbedAppearance(data.lang, data.theme, data.calendar);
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
