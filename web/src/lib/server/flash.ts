import type { Cookies } from '@sveltejs/kit';

import { isKey, type Key } from '#lib/i18n/index.js';

/** A message for the next page this visitor sees (after a redirect): a translation key, and for
 * errors that have one a detail from the server. Kept in a cookie that the next page load takes. */
export interface Flash {
  type: 'success' | 'error';
  key: Key;
  detail?: string;
}

const COOKIE = 'flash';

export function setFlash(cookies: Cookies, type: Flash['type'], key: Key, detail?: string): void {
  const flash: Flash = { type, key, ...(detail ? { detail: detail.slice(0, 300) } : {}) };
  cookies.set(COOKIE, JSON.stringify(flash), { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 });
}

export function takeFlash(cookies: Cookies): Flash | null {
  const raw = cookies.get(COOKIE);
  if (!raw) return null;
  cookies.delete(COOKIE, { path: '/' });
  try {
    const flash = JSON.parse(raw) as Partial<Flash>;
    if ((flash.type === 'success' || flash.type === 'error') && typeof flash.key === 'string' && isKey(flash.key)) {
      return { type: flash.type, key: flash.key, detail: typeof flash.detail === 'string' ? flash.detail : undefined };
    }
  } catch {
    // not ours: nothing to show
  }
  return null;
}
