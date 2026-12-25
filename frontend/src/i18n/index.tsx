import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Lang } from '../types';
import { UI_LANGUAGES } from '../lib/languages';
import { en } from './en';
import { hi } from './hi';
import { mr } from './mr';
import { te } from './te';
import { ta } from './ta';
import { kn } from './kn';
import { extra } from './more';

export const LANGS: Lang[] = UI_LANGUAGES.map((l) => l.code);
export const LANG_NAMES: Record<string, string> = Object.fromEntries(UI_LANGUAGES.map((l) => [l.code, l.name]));

const full: Record<string, Record<string, string>> = { en, hi, mr, te, ta, kn };

// Every UI language starts from English, then its own words on top.
const dicts: Record<string, Record<string, string>> = {};
for (const code of LANGS) {
  dicts[code] = code === 'en' ? en : { ...en, ...(full[code] ?? {}), ...(extra[code] ?? {}) };
}

const STORAGE_KEY = 'kp_lang';

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nValue>({ lang: 'en', setLang: () => {}, t: (k) => en[k] ?? k });

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && LANGS.includes(saved)) return saved;
    const nav = navigator.language.slice(0, 2);
    if (LANGS.includes(nav)) return nav;
  } catch {
    // ignore
  }
  return 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  const value = useMemo<I18nValue>(() => {
    const setLang = (next: Lang) => {
      setLangState(next);
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore
      }
    };
    const t = (key: string) => dicts[lang]?.[key] ?? en[key] ?? key;
    return { lang, setLang, t };
  }, [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
