import { translate } from '#lib/i18n/index.js';
import { api, withQuery, type NamedPage } from '#lib/server/api.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const page = Number(/^\d{1,6}$/.exec(event.url.searchParams.get('page') ?? '')?.[0] ?? 1) || 1;
  const tags = await api<NamedPage>(event, withQuery('/api/v1/tags', { page }));
  const { lang, site } = event.locals;
  return { tags, seo: { title: `${translate(lang, 'all_tags')} - ${site.site_name}`, noindex: page > 1 } };
};
