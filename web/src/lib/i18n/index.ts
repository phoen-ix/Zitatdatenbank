import { de } from './de.js';
import { en } from './en.js';

export type Lang = 'de' | 'en';
export type Key = keyof typeof de;

export const LANGS: readonly Lang[] = ['de', 'en'];
const catalogs: Record<Lang, Record<Key, string>> = { de, en };

/** The text of `key` in `lang`, with `{name}` places filled from `vars`. */
export function translate(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  return catalogs[lang][key].replace(/\{(\w+)\}/g, (place, name: string) => String(vars[name] ?? place));
}

export const isKey = (key: string): key is Key => key in de;

/** 517.610 in German, 517,610 in English. */
export const formatNumber = (lang: Lang, n: number): string => new Intl.NumberFormat(lang).format(n);

/** A date and time in the reader's language; `timeZone` fixed so server and browser render the same text. */
export const formatDateTime = (lang: Lang, iso: string): string =>
  new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(iso));

/** The language a visitor asks for with Accept-Language, among ours. */
export function preferred(acceptLanguage: string | null): Lang {
  for (const part of (acceptLanguage ?? '').split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (code === 'de' || code === 'en') return code;
  }
  return 'de';
}
