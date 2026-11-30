import { translate } from '#lib/i18n/index.js';
import { quoteList } from '#lib/server/lists.js';
import { named } from '#lib/server/named.js';
import { authorUrl } from '#lib/urls.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const author = await named(event, 'authors', event.params.ref);
  const page = await quoteList(event, { author: author.id });
  const { lang, site } = event.locals;
  const title = translate(lang, 'quotes_by', { name: author.name });
  event.locals.jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: author.name,
    url: event.url.origin + authorUrl(author),
  };
  return {
    author,
    ...page,
    seo: {
      title: `${title} - ${site.site_name}`,
      description: `${new Intl.NumberFormat(lang).format(author.quote_count)} ${title}`,
      noindex: page.variant,
    },
  };
};
