import { redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { backTo } from '#lib/server/admin.js';
import { optional, type Quote } from '#lib/server/api.js';
import { setFlash } from '#lib/server/flash.js';
import { saveQuote } from '#lib/server/quoteForm.js';

import type { Actions, PageServerLoad } from './$types';

const number = (id: string): number => (/^\d{1,15}$/.test(id) ? Number(id) : 0);

export const load: PageServerLoad = async (event) => {
  const back = backTo(event, null, '/admin/quotes');
  const quote = await optional<Quote>(event, `/api/v1/quotes/${number(event.params.id)}`);
  if (!quote) {
    setFlash(event.cookies, 'error', 'quote_not_found');
    redirect(303, back);
  }
  const { lang, site } = event.locals;
  return {
    id: quote.id,
    back,
    values: {
      text: quote.text,
      author: quote.author?.name ?? '',
      citation: quote.citation ?? '',
      language: quote.language,
      tags: quote.tags.map((tag) => tag.name).join(', '),
    },
    seo: { title: `${translate(lang, 'edit_quote')} #${quote.id} - ${site.site_name}`, noindex: true },
  };
};

export const actions: Actions = { default: (event) => saveQuote(event, number(event.params.id)) };
