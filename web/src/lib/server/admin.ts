/* What the admin's form actions share: sending a change to the API, and the way back to the list. */

import { redirect, type RequestEvent } from '@sveltejs/kit';

import { isKey, type Key } from '#lib/i18n/index.js';
import { localPath } from '#lib/localPath.js';
import { SESSION, call, loginUrl } from '#lib/server/api.js';
import { setFlash, type Flash } from '#lib/server/flash.js';

export interface Sent<T> {
  ok: boolean;
  status: number;
  /** The answer's JSON (an `{error, detail?}` object when not ok). */
  body: T & { error?: string; detail?: string };
}

/** A change sent to the API. A session that has ended goes to the login page; every other answer comes back. */
export async function send<T = unknown>(
  event: RequestEvent,
  method: string,
  path: string,
  init: { json?: unknown; body?: BodyInit; headers?: Record<string, string> } = {},
): Promise<Sent<T>> {
  const response = await call(event, `/api/v1/admin${path}`, { method, ...init }).catch(() => null);
  if (!response) return { ok: false, status: 503, body: { error: 'service_unavailable' } as Sent<T>['body'] };
  if (response.status === 401) {
    event.cookies.delete(SESSION, { path: '/' });
    setFlash(event.cookies, 'error', 'login_required');
    redirect(303, loginUrl(event));
  }
  const text = await response.text();
  let body = {} as Sent<T>['body'];
  try {
    if (text) body = JSON.parse(text) as Sent<T>['body'];
  } catch {
    // not JSON: an empty body is all a caller needs to know
  }
  return { ok: response.ok, status: response.status, body };
}

// The API's error keys that are not the page's own text keys.
const KEYS: Record<string, Key> = { invalid_csv: 'import_failed', service_unavailable: 'service_unavailable' };

/** The message for an answer that was not ok: the API's error key as text, with its detail if it has one. */
export function failure(sent: Sent<unknown>, fallback: Key = 'internal_error'): Flash {
  const error = sent.body.error ?? '';
  const key = KEYS[error] ?? (isKey(error) ? error : fallback);
  return { type: 'error', key, ...(sent.body.detail ? { detail: sent.body.detail } : {}) };
}

/** The page a form came from and goes back to (its hidden `next` field, or `?next=`): a path on this site, else `fallback`. */
export function backTo(event: RequestEvent, form: FormData | null, fallback: string): string {
  const next = form?.get('next') ?? event.url.searchParams.get('next');
  return localPath(typeof next === 'string' ? next : null) ?? fallback;
}
