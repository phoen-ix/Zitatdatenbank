import { translate } from '#lib/i18n/index.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
  seo: { title: `${translate(locals.lang, 'favourites_title')} - ${locals.site.site_name}`, noindex: true },
});
