'use client';

import React, { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import type { Locale } from '@/lib/types/domain';
import { DICTIONARIES, type Dictionary } from './dictionaries';

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Dictionary;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const LOCALE_KEY = 'nehra_locale';
const LOCALE_EVENT = 'nehra-locale-change';

let memoryLocale: Locale | null = null;

function subscribeLocale(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(LOCALE_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(LOCALE_EVENT, cb);
  };
}

function getLocaleSnapshot(): Locale {
  if (memoryLocale) return memoryLocale;
  try {
    return window.localStorage.getItem(LOCALE_KEY) === 'en' ? 'en' : 'id';
  } catch {
    return 'id';
  }
}

function getLocaleServerSnapshot(): Locale {
  return 'id';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore(
    subscribeLocale,
    getLocaleSnapshot,
    getLocaleServerSnapshot
  );

  const setLocale = useCallback((next: Locale) => {
    memoryLocale = next;
    try {
      window.localStorage.setItem(LOCALE_KEY, next);
    } catch {
      // Ignore storage failures; memoryLocale keeps toggle working.
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(LOCALE_EVENT));
    }
  }, []);

  return (
    <I18nContext.Provider
      value={{
        locale,
        setLocale,
        t: DICTIONARIES[locale] as unknown as Dictionary,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
