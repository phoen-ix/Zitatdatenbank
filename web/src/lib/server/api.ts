/* The one way the site talks to the API (on the compose network; it has no published port).
 * Every call carries the visitor's address, which the rate limits count by, and the admin's token
 * when the session cookie holds one. */

import { error, isHttpError, redirect, type RequestEvent } from '@sveltejs/kit';

import type { SavedTheme } from '#lib/themes.js';
import { withQuery } from '#lib/urls.js';

export { withQuery };

const API = (process.env.API_URL ?? 'http://api:8000').replace(/\/$/, '');

export const SESSION = 'session';

export interface Named {
  id: number;
  name: string;
  quote_count: number;
  slug: string;
}

export interface Quote {
  id: number;
  text: string;
  language: 'de' | 'en';
  /** The collection the quote came with. */
  source: string | null;
  /** Where it is written: work, page, issue. */
  citation: string | null;
  author: Named | null;
  tags: Named[];
  /** In search results: the text in pieces, plain and matching in turn, plain first. */
  segments?: string[];
  related?: Quote[];
}

export interface QuoteList {
  items: Quote[];
  next: number | null;
  prev: number | null;
  total: number | null;
}

export interface NamedPage {
  items: Named[];
  total: number;
  page: number;
  pages: number;
}

export interface SearchResult {
  items: Quote[];
  authors: Named[];
  tags: Named[];
  total: number;
  page: number;
  pages: number;
}

export interface Site {
  site_name: string;
  quotes_per_page: number;
  theme: SavedTheme;
  totals: { quotes: number; authors: number; tags: number; languages: Record<string, number> };
}

/** The request as the API gets it. `json` is sent as the JSON body. */
export function call(
  event: RequestEvent,
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<Response> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set('X-Client-IP', event.getClientAddress());
  headers.set('X-Site-Page', '1'); // a page being rendered, not a program reading the API (its limits differ)
  const token = event.cookies.get(SESSION);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json');
    rest.body = JSON.stringify(json);
  }
  return fetch(API + path, { ...rest, headers });
}

/** Where someone who must sign in first is sent: to the login page, and afterwards back to the page
 * they were on (a page, never a form's POST address). */
export function loginUrl(event: RequestEvent): string {
  const back = event.url.pathname + (event.request.method === 'GET' ? event.url.search : '');
  return withQuery('/login', { next: back });
}

/** The JSON of a successful answer. Anything else ends the request: an expired session goes to the
 * login page, the rest becomes the error page for that status. */
export async function api<T>(event: RequestEvent, path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  let response: Response;
  try {
    response = await call(event, path, init);
  } catch {
    error(503, 'service_unavailable', { key: 'service_unavailable' });
  }
  if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T;
  if (response.status === 401) {
    event.cookies.delete(SESSION, { path: '/' });
    redirect(303, loginUrl(event));
  }
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  const key = { 404: 'page_not_found', 429: 'rate_limited', 503: 'service_unavailable' }[response.status];
  error(response.status, body.error ?? 'error', { key });
}

/** Like `api`, but a 404 is an answer (null), not the error page. */
export async function optional<T>(event: RequestEvent, path: string): Promise<T | null> {
  try {
    return await api<T>(event, path);
  } catch (e) {
    if (isHttpError(e, 404)) return null;
    throw e;
  }
}
