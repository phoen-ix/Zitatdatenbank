import { error } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { optional, type Quote } from '#lib/server/api.js';
import { authorUrl, excerpt } from '#lib/urls.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  if (!/^\d{1,15}$/.test(event.params.id)) error(404, 'quote_not_found', { key: 'quote_not_found' });
  const quote = await optional<Quote>(event, `/api/v1/quotes/${event.params.id}`);
  if (!quote) error(404, 'quote_not_found', { key: 'quote_not_found' });
  const { lang, site } = event.locals;
  const author = quote.author?.name ?? translate(lang, 'unknown_author');
  event.locals.jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Quotation',
    text: quote.text.replaceAll('//', '\n'),
    inLanguage: quote.language,
    url: `${event.url.origin}/quote/${quote.id}`,
    ...(quote.author
      ? { creator: { '@type': 'Person', name: quote.author.name, url: event.url.origin + authorUrl(quote.author) } }
      : {}),
  };
  return {
    quote,
    seo: {
      title: `${excerpt(quote.text, 60)} — ${author} - ${site.site_name}`,
      description: `${excerpt(quote.text, 150)} — ${author}`,
      type: 'article' as const,
    },
  };
};
