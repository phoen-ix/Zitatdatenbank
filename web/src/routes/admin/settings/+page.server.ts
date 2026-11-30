import { fail, redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { failure, send } from '#lib/server/admin.js';
import { api } from '#lib/server/api.js';
import { setFlash } from '#lib/server/flash.js';
import { text } from '#lib/server/form.js';

import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const settings = await api<{ site_name: string; quotes_per_page: number }>(event, '/api/v1/admin/settings');
  const { lang, site } = event.locals;
  return {
    // An emptied name shows as the default the site falls back to.
    siteName: settings.site_name || site.site_name,
    perPage: settings.quotes_per_page,
    seo: { title: `${translate(lang, 'admin_settings')} - ${site.site_name}`, noindex: true },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const perPage = Number(text(form, 'quotes_per_page'));
    const sent = await send(event, 'PUT', '/settings', {
      json: { site_name: text(form, 'site_name'), quotes_per_page: Number.isInteger(perPage) ? perPage : 20 },
    });
    if (!sent.ok) return fail(sent.status, { flash: failure(sent) });
    setFlash(event.cookies, 'success', 'settings_saved');
    redirect(303, '/admin/settings');
  },
};
