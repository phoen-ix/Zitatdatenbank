import type { RequestEvent } from '@sveltejs/kit';

import { api, withQuery, type QuoteList } from '#lib/server/api.js';

const number = (value: string | null): number | null => (value && /^\d{1,15}$/.test(value) ? Number(value) : null);

/** A page of quotes for a list page (all quotes, an author's, a tag's): the filters and the place in
 * the list come from the page's own address, `fixed` is what the page itself is about. */
export async function quoteList(event: RequestEvent, fixed: { author?: number; tag?: number } = {}) {
  const params = event.url.searchParams;
  const language = ['de', 'en'].includes(params.get('language') ?? '') ? params.get('language')! : '';
  const sort = params.get('sort') === 'oldest' ? 'oldest' : 'newest';
  const after = number(params.get('after'));
  const before = number(params.get('before'));
  const list = await api<QuoteList>(event, withQuery('/api/v1/quotes', { ...fixed, language, sort, after, before }));
  const kept = { language, sort: sort === 'oldest' ? sort : '' };
  return {
    list,
    language,
    sort,
    prev: list.prev ? withQuery(event.url.pathname, { ...kept, before: list.prev }) : null,
    next: list.next ? withQuery(event.url.pathname, { ...kept, after: list.next }) : null,
    /** A filtered, sorted or later page is a view of the list, not a page of its own for a search engine. */
    variant: !!(language || sort === 'oldest' || after || before),
  };
}
