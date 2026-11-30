import { translate } from '#lib/i18n/index.js';
import { quoteList } from '#lib/server/lists.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const page = await quoteList(event);
  const { lang, site } = event.locals;
  return {
    ...page,
    seo: { title: `${translate(lang, 'browse_quotes')} - ${site.site_name}`, noindex: page.variant },
  };
};
