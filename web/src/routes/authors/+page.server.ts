import { translate } from '#lib/i18n/index.js';
import { api, withQuery, type NamedPage } from '#lib/server/api.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const params = event.url.searchParams;
  const letter = /^[A-Za-z]$/.test(params.get('letter') ?? '') ? params.get('letter')!.toUpperCase() : '';
  const page = Number(/^\d{1,6}$/.exec(params.get('page') ?? '')?.[0] ?? 1) || 1;
  const authors = await api<NamedPage>(event, withQuery('/api/v1/authors', { letter, page }));
  const { lang, site } = event.locals;
  return {
    authors,
    letter,
    seo: { title: `${translate(lang, 'all_authors')} - ${site.site_name}`, noindex: page > 1 || !!letter },
  };
};
