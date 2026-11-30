import { translate } from '#lib/i18n/index.js';
import { api, optional, type NamedPage, type Quote } from '#lib/server/api.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const { lang, site } = event.locals;
  event.setHeaders({ 'cache-control': 'no-store' }); // a random quote: never the one from before

  // In the reader's language when there are quotes in it, else from all of them. One after the other,
  // in this order: the screenshots' seeded random generator must be drawn from the same way every time.
  const language = site.totals.languages[lang] ? `?language=${lang}` : '';
  const today = await optional<{ date: string; quote: Quote }>(event, `/api/v1/quotes/today${language}`);
  const random = await optional<Quote>(event, `/api/v1/quotes/random${language}`);
  const tags = await api<NamedPage>(event, '/api/v1/tags?limit=14');

  event.locals.jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: site.site_name,
    url: event.url.origin,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${event.url.origin}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
  return {
    today: today?.quote ?? null,
    random,
    tags: tags.items,
    seo: {
      title: `${site.site_name} - ${translate(lang, 'nav_home')}`,
      description: translate(lang, 'meta_description', {
        quotes: new Intl.NumberFormat(lang).format(site.totals.quotes),
        authors: new Intl.NumberFormat(lang).format(site.totals.authors),
      }),
    },
  };
};
