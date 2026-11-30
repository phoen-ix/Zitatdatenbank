import { translate } from '#lib/i18n/index.js';
import { api, type QuoteList } from '#lib/server/api.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const recent = await api<QuoteList>(event, '/api/v1/quotes?limit=10');
  const { lang, site } = event.locals;
  return {
    recent: recent.items,
    seo: { title: `${translate(lang, 'admin_dashboard')} - ${site.site_name}`, noindex: true },
  };
};
