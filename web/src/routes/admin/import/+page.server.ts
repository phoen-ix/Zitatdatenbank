import { fail, redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { failure, send } from '#lib/server/admin.js';
import { withQuery } from '#lib/server/api.js';
import { setFlash, type Flash } from '#lib/server/flash.js';
import { text } from '#lib/server/form.js';

import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
  seo: { title: `${translate(locals.lang, 'admin_import')} - ${locals.site.site_name}`, noindex: true },
});

export const actions: Actions = {
  /** The uploaded CSV goes to the API as it is; its quotes are imported without any cleanup. */
  default: async (event) => {
    const form = await event.request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) {
      return fail(422, { flash: { type: 'error', key: 'file_missing' } satisfies Flash });
    }
    const sent = await send<{ imported: number }>(
      event,
      'POST',
      withQuery('/import', {
        language: text(form, 'language') === 'en' ? 'en' : 'de',
        source: text(form, 'source').trim(),
        default_tags: text(form, 'default_tags').trim(),
      }),
      { body: await file.arrayBuffer(), headers: { 'content-type': 'text/csv' } },
    );
    if (!sent.ok) return fail(sent.status, { flash: failure(sent, 'import_failed') });
    setFlash(event.cookies, 'success', 'import_done', String(sent.body.imported));
    redirect(303, '/admin/import');
  },
};
