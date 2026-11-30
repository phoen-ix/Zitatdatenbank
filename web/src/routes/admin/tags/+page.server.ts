import { fail, redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { backTo, failure, send } from '#lib/server/admin.js';
import { api, withQuery, type NamedPage } from '#lib/server/api.js';
import { setFlash } from '#lib/server/flash.js';
import { text } from '#lib/server/form.js';

import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const params = event.url.searchParams;
  const q = (params.get('q') ?? '').trim().slice(0, 200);
  const page = Number(/^\d{1,6}$/.exec(params.get('page') ?? '')?.[0] ?? 1) || 1;
  const tags = await api<NamedPage>(event, withQuery('/api/v1/admin/tags', { q, page }));
  const { lang, site } = event.locals;
  return {
    q,
    tags,
    here: event.url.pathname + event.url.search,
    seo: { title: `${translate(lang, 'admin_tags')} - ${site.site_name}`, noindex: true },
  };
};

export const actions: Actions = {
  add: async (event) => {
    const form = await event.request.formData();
    const sent = await send(event, 'POST', '/tags', { json: { name: text(form, 'name') } });
    if (!sent.ok) return fail(sent.status, { name: text(form, 'name'), flash: failure(sent) });
    setFlash(event.cookies, 'success', 'saved');
    redirect(303, backTo(event, form, '/admin/tags'));
  },

  delete: async (event) => {
    const form = await event.request.formData();
    const sent = await send(event, 'DELETE', `/tags/${Number(text(form, 'id')) || 0}`);
    if (sent.ok) setFlash(event.cookies, 'success', 'tag_deleted');
    redirect(303, backTo(event, form, '/admin/tags'));
  },
};
