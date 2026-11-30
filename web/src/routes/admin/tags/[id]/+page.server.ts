import { fail, redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { backTo, failure, send } from '#lib/server/admin.js';
import { api, optional, withQuery, type Named, type NamedPage } from '#lib/server/api.js';
import { setFlash, type Flash } from '#lib/server/flash.js';
import { text } from '#lib/server/form.js';

import type { Actions, PageServerLoad } from './$types';

const number = (id: string): number => (/^\d{1,15}$/.test(id) ? Number(id) : 0);

export const load: PageServerLoad = async (event) => {
  const back = backTo(event, null, '/admin/tags');
  const tag = await optional<Named>(event, `/api/v1/tags/${number(event.params.id)}`);
  if (!tag) {
    setFlash(event.cookies, 'error', 'tag_not_found');
    redirect(303, back);
  }
  const { lang, site } = event.locals;
  return {
    tag,
    back,
    seo: { title: `${translate(lang, 'edit_tag')}: ${tag.name} - ${site.site_name}`, noindex: true },
  };
};

export const actions: Actions = {
  rename: async (event) => {
    const form = await event.request.formData();
    const name = text(form, 'name');
    const sent = await send(event, 'PATCH', `/tags/${number(event.params.id)}`, { json: { name } });
    if (!sent.ok) return fail(sent.status, { name, flash: failure(sent, 'tag_not_found') });
    setFlash(event.cookies, 'success', 'saved');
    redirect(303, backTo(event, form, '/admin/tags'));
  },

  /** Every quote of this tag gets the tag named in `into` instead. */
  merge: async (event) => {
    const form = await event.request.formData();
    const into = text(form, 'into').trim();
    const notFound = { into, flash: { type: 'error', key: 'tag_not_found' } satisfies Flash };
    if (!into) return fail(422, notFound);
    // The other tag is named, not numbered: found among the tags that contain the name, by its whole name.
    const candidates = await api<NamedPage>(event, withQuery('/api/v1/admin/tags', { q: into, limit: 100 }));
    const target = candidates.items.find((tag) => tag.name.toLowerCase() === into.toLowerCase());
    if (!target || target.id === number(event.params.id)) return fail(422, notFound);
    const sent = await send(event, 'POST', `/tags/${number(event.params.id)}/merge`, { json: { into: target.id } });
    if (!sent.ok) return fail(sent.status, { into, flash: failure(sent, 'tag_not_found') });
    setFlash(event.cookies, 'success', 'tag_merged');
    redirect(303, backTo(event, form, '/admin/tags'));
  },
};
