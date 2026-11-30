import { translate } from '#lib/i18n/index.js';
import { quoteList } from '#lib/server/lists.js';
import { named } from '#lib/server/named.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const tag = await named(event, 'tags', event.params.ref);
  const page = await quoteList(event, { tag: tag.id });
  const { lang, site } = event.locals;
  const title = translate(lang, 'quotes_about', { name: tag.name });
  return {
    tag,
    ...page,
    seo: {
      title: `${title} - ${site.site_name}`,
      description: `${new Intl.NumberFormat(lang).format(tag.quote_count)} ${title}`,
      noindex: page.variant,
    },
  };
};
