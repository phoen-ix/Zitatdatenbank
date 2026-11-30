import { translate } from '#lib/i18n/index.js';
import { backTo } from '#lib/server/admin.js';
import { saveQuote } from '#lib/server/quoteForm.js';

import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
  const { lang, site } = event.locals;
  return {
    back: backTo(event, null, '/admin/quotes'),
    values: { text: '', author: '', citation: '', language: lang, tags: '' },
    seo: { title: `${translate(lang, 'add_quote')} - ${site.site_name}`, noindex: true },
  };
};

export const actions: Actions = { default: (event) => saveQuote(event, null) };
