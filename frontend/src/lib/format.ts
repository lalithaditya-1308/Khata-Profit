import type { Lang, Unit } from '../types';
import { UI_LANGUAGES, localeFor as localeOf } from './languages';

export const LANG_LOCALE: Record<string, string> = Object.fromEntries(UI_LANGUAGES.map((l) => [l.code, l.locale]));

export const LANG_NAMES: Record<string, string> = Object.fromEntries(UI_LANGUAGES.map((l) => [l.code, l.name]));

/** BCP47 locale for a language code. Falls back to en-IN. */
export function localeFor(lang: Lang): string {
  return localeOf(lang);
}

export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

/** Round a quantity to 3 decimals. */
export function qty3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatMoney(paise: number, lang: Lang = 'en'): string {
  const rupees = paise / 100;
  try {
    return new Intl.NumberFormat(localeFor(lang), {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
    }).format(rupees);
  } catch {
    return `₹${rupees.toFixed(2)}`;
  }
}

export function formatQty(qty: number, unit: Unit): string {
  const n = Number.isInteger(qty) ? String(qty) : String(qty3(qty));
  return `${n} ${unit}`;
}

export function formatDateTime(iso: string, lang: Lang = 'en'): string {
  const d = new Date(iso);
  try {
    return new Intl.DateTimeFormat(localeFor(lang), {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function formatDate(iso: string, lang: Lang = 'en'): string {
  try {
    return new Intl.DateTimeFormat(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric' }).format(
      new Date(iso),
    );
  } catch {
    return new Date(iso).toLocaleDateString();
  }
}

export function formatTime(iso: string, lang: Lang = 'en'): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  let time = '';
  try {
    time = new Intl.DateTimeFormat(localeFor(lang), { hour: 'numeric', minute: '2-digit' }).format(d);
  } catch {
    time = d.toLocaleTimeString();
  }
  if (sameDay) return time;
  if (isYesterday) return `${formatDate(iso, lang)} ${time}`;
  return formatDateTime(iso, lang);
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: ignore in demo
  }
}

export function productName(
  p: { name: string; nameI18n?: Partial<Record<Lang, string>> },
  lang: Lang,
): string {
  return p.nameI18n?.[lang] || p.name;
}
