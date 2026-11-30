import { isHttpError } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { api, optional, withQuery, type Named, type SearchResult } from '#lib/server/api.js';

import type { PageServerLoad } from './$types';

const id = (value: string | null): number | null => (value && /^\d{1,15}$/.test(value) ? Number(value) : null);

export const load: PageServerLoad = async (event) => {
  const params = event.url.searchParams;
  const q = (params.get('q') ?? '').trim().slice(0, 200);
  const language = ['de', 'en'].includes(params.get('language') ?? '') ? params.get('language')! : '';
  const author = id(params.get('author'));
  const tag = id(params.get('tag'));
  const page = Math.min(id(params.get('page')) ?? 1, 1000) || 1;

  let result: SearchResult | null = null;
  let tooBroad = false;
  if (q) {
    try {
      result = await api<SearchResult>(event, withQuery('/api/v1/search', { q, language, author, tag, page }));
    } catch (e) {
      if (!isHttpError(e, 422)) throw e;
      tooBroad = true; // ended by the API: a common word plus a filter can take too long
    }
  }
  // The author or tag the search is narrowed to, by name, for the page to say so.
  const within = {
    author: author ? await optional<Named>(event, `/api/v1/authors/${author}`) : null,
    tag: tag ? await optional<Named>(event, `/api/v1/tags/${tag}`) : null,
  };
  const { lang, site } = event.locals;
  return {
    q,
    language,
    within,
    result,
    tooBroad,
    seo: {
      title: `${q ? `${translate(lang, 'search_results_for')} "${q}"` : translate(lang, 'nav_search')} - ${site.site_name}`,
      noindex: true,
    },
  };
};
