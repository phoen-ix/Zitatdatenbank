import { page } from '$app/state';

import { formatNumber, translate, type Key, type Lang } from '#lib/i18n/index.js';

/** The reader's language (set per request by the server, in the root layout's data). */
export const lang = (): Lang => page.data.lang ?? 'de';

/** The text of `key` in the reader's language. */
export const t = (key: Key, vars?: Record<string, string | number>): string => translate(lang(), key, vars);

/** A number as the reader's language writes it. */
export const n = (value: number): string => formatNumber(lang(), value);
