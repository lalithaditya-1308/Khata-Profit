import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { localeFor } from './languages';

export type VoiceEngine = 'browser' | 'wispr' | 'ai';

export interface VoicePrefs {
  engine: VoiceEngine;
  wisprKey: string;
  /** OpenAI-compatible AI provider settings (speech + order understanding). */
  aiKey: string;
  aiBaseUrl: string;
  aiModel: string;
  aiSttModel: string;
  /** ISO 639-1 codes the person speaks. Empty means auto detect. */
  langs: string[];
}

interface VoiceValue extends VoicePrefs {
  setEngine: (engine: VoiceEngine) => void;
  setWisprKey: (key: string) => void;
  setAiKey: (key: string) => void;
  setAiBaseUrl: (url: string) => void;
  setAiModel: (model: string) => void;
  setAiSttModel: (model: string) => void;
  setLangs: (langs: string[]) => void;
}

const STORAGE_KEY = 'kp_voice_v1';
const DEFAULTS: VoicePrefs = {
  engine: 'browser',
  wisprKey: '',
  aiKey: '',
  aiBaseUrl: 'https://api.openai.com/v1',
  aiModel: 'gpt-4o-mini',
  aiSttModel: 'whisper-1',
  langs: [],
};

function load(): VoicePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const v = JSON.parse(raw) as Partial<VoicePrefs>;
    return {
      engine: v.engine === 'wispr' || v.engine === 'ai' ? v.engine : 'browser',
      wisprKey: typeof v.wisprKey === 'string' ? v.wisprKey : '',
      aiKey: typeof v.aiKey === 'string' ? v.aiKey : '',
      aiBaseUrl: typeof v.aiBaseUrl === 'string' && v.aiBaseUrl.trim() ? v.aiBaseUrl : DEFAULTS.aiBaseUrl,
      aiModel: typeof v.aiModel === 'string' && v.aiModel.trim() ? v.aiModel : DEFAULTS.aiModel,
      aiSttModel: typeof v.aiSttModel === 'string' && v.aiSttModel.trim() ? v.aiSttModel : DEFAULTS.aiSttModel,
      langs: Array.isArray(v.langs) ? v.langs.filter((x): x is string => typeof x === 'string') : [],
    };
  } catch {
    return DEFAULTS;
  }
}

function save(prefs: VoicePrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

const INDIC = new Set(['hi', 'mr', 'te', 'ta', 'kn', 'bn', 'gu', 'pa', 'ml', 'ur', 'ne', 'or', 'as', 'si']);

/**
 * Browser voice listens to one language at a time.
 * For mixed speech like Hindi-English, Telugu-English, or Tamil-English,
 * en-IN hears both the English words and the Indian words best.
 */
export function browserLocaleFor(langs: string[], uiLang: string): string {
  if (langs.length === 0) return localeFor(uiLang);
  if (langs.includes('en') && langs.some((l) => INDIC.has(l))) return 'en-IN';
  return localeFor(langs[0]);
}

const VoiceContext = createContext<VoiceValue>({
  ...DEFAULTS,
  setEngine: () => {},
  setWisprKey: () => {},
  setAiKey: () => {},
  setAiBaseUrl: () => {},
  setAiModel: () => {},
  setAiSttModel: () => {},
  setLangs: () => {},
});

export function VoiceProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<VoicePrefs>(load);

  const value = useMemo<VoiceValue>(() => {
    const put = (next: VoicePrefs) => {
      setPrefs(next);
      save(next);
    };
    return {
      ...prefs,
      setEngine: (engine) => put({ ...prefs, engine }),
      setWisprKey: (wisprKey) => put({ ...prefs, wisprKey }),
      setAiKey: (aiKey) => put({ ...prefs, aiKey }),
      setAiBaseUrl: (aiBaseUrl) => put({ ...prefs, aiBaseUrl }),
      setAiModel: (aiModel) => put({ ...prefs, aiModel }),
      setAiSttModel: (aiSttModel) => put({ ...prefs, aiSttModel }),
      setLangs: (langs) => put({ ...prefs, langs }),
    };
  }, [prefs]);

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}

export function useVoice(): VoiceValue {
  return useContext(VoiceContext);
}
