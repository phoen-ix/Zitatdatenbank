import { translate } from '#lib/i18n/index.js';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
  seo: { title: `${translate(locals.lang, 'credits')} - ${locals.site.site_name}` },
});
