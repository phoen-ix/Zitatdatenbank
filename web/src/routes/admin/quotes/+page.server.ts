import { fail, redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { backTo, failure, send } from '#lib/server/admin.js';
import { api, withQuery, type QuoteList, type SearchResult } from '#lib/server/api.js';
import { setFlash, type Flash } from '#lib/server/flash.js';
import { text } from '#lib/server/form.js';

import type { Actions, PageServerLoad } from './$types';

const PER_PAGE = 50;
const id = (value: string | null): number | null => (value && /^\d{1,15}$/.test(value) ? Number(value) : null);

export const load: PageServerLoad = async (event) => {
  const params = event.url.searchParams;
  const q = (params.get('q') ?? '').trim().slice(0, 200);
  const author = id(params.get('author'));
  const tag = id(params.get('tag'));
  const here = event.url.pathname + event.url.search;
  const { lang, site } = event.locals;
  const seo = { title: `${translate(lang, 'admin_quotes')} - ${site.site_name}`, noindex: true };

  if (q) {
    // Found by the words of the text, best match first; the authors and tags of that name are offered too.
    const page = id(params.get('page')) ?? 1;
    const found = await api<SearchResult>(
      event,
      withQuery('/api/v1/search', { q, author, tag, page, limit: PER_PAGE }),
    );
    return { q, here, quotes: found.items, found, list: null, prev: null, next: null, seo };
  }
  const list = await api<QuoteList>(
    event,
    withQuery('/api/v1/quotes', {
      author,
      tag,
      after: id(params.get('after')),
      before: id(params.get('before')),
      limit: PER_PAGE,
    }),
  );
  return {
    q,
    here,
    quotes: list.items,
    found: null,
    list,
    prev: list.prev ? withQuery('/admin/quotes', { author, tag, before: list.prev }) : null,
    next: list.next ? withQuery('/admin/quotes', { author, tag, after: list.next }) : null,
    seo,
  };
};

export const actions: Actions = {
  /** One quote, from its row. */
  delete: async (event) => {
    const form = await event.request.formData();
    const sent = await send(event, 'DELETE', `/quotes/${id(text(form, 'id')) ?? 0}`);
    if (sent.ok) setFlash(event.cookies, 'success', 'quote_deleted');
    redirect(303, backTo(event, form, '/admin/quotes'));
  },

  /** The ticked quotes: remove them, or give them a tag, or take one off. */
  bulk: async (event) => {
    const form = await event.request.formData();
    const ids = form
      .getAll('ids')
      .map((value) => id(typeof value === 'string' ? value : null))
      .filter((n) => n !== null);
    if (!ids.length) return fail(422, { flash: { type: 'error', key: 'bulk_none' } satisfies Flash });
    const action = text(form, 'bulk');
    const sent = await send<{ affected: number }>(event, 'POST', '/quotes/bulk', {
      json: {
        ids,
        action: ['delete', 'add_tag', 'remove_tag'].includes(action) ? action : 'none',
        tag: text(form, 'tag'),
      },
    });
    if (!sent.ok) return fail(sent.status === 422 ? 422 : 500, { flash: failure(sent) });
    setFlash(event.cookies, 'success', 'bulk_done', String(sent.body.affected));
    redirect(303, backTo(event, form, '/admin/quotes'));
  },
};
