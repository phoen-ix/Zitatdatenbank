import type { Named } from '#lib/server/api.js';

/* Addresses carry the id (which finds the row) and a readable tail the API computes from the name:
 * a renamed tag keeps its links, and a wrong tail is redirected to the right one. */
const withSlug = (base: string, named: Pick<Named, 'id' | 'slug'>): string =>
  `${base}/${named.id}${named.slug ? `-${named.slug}` : ''}`;

export const authorUrl = (author: Pick<Named, 'id' | 'slug'>): string => withSlug('/authors', author);
export const tagUrl = (tag: Pick<Named, 'id' | 'slug'>): string => withSlug('/tags', tag);
export const quoteUrl = (id: number): string => `/quote/${id}`;

/** The id in `12-johann-wolfgang-von-goethe`, or null when the address does not start with one. */
export function idOf(ref: string): number | null {
  const id = /^(\d{1,15})(?:-|$)/.exec(ref);
  return id ? Number(id[1]) : null;
}

/** A text cut to at most `max` characters at a word, for titles and descriptions. */
export function excerpt(text: string, max: number): string {
  const flat = text.replaceAll('//', ' ').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const whole = flat[max - 1] === ' ' || !cut.includes(' ') ? cut : cut.slice(0, cut.lastIndexOf(' '));
  return whole.trimEnd() + '…';
}

/** `/path?a=1&b=2` without the parameters that are empty. */
export function withQuery(path: string, params: Record<string, string | number | null | undefined>): string {
  const query = Object.entries(params)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`);
  return query.length ? `${path}?${query.join('&')}` : path;
}
