import { fail, redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { failure, send } from '#lib/server/admin.js';
import { api } from '#lib/server/api.js';
import { setFlash } from '#lib/server/flash.js';
import { text } from '#lib/server/form.js';

import type { Actions, PageServerLoad } from './$types';

interface Backups {
  backups: { filename: string; size: number; modified: string }[];
  log: { ran_at: string; level: string; message: string }[];
}

export const load: PageServerLoad = async (event) => {
  const { backups, log } = await api<Backups>(event, '/api/v1/admin/backups');
  const { lang, site } = event.locals;
  return { backups, log, seo: { title: `${translate(lang, 'admin_backup')} - ${site.site_name}`, noindex: true } };
};

const file = (form: FormData): string => encodeURIComponent(text(form, 'file'));

export const actions: Actions = {
  create: async (event) => {
    const sent = await send(event, 'POST', '/backups');
    if (!sent.ok) return fail(sent.status, { flash: failure(sent, 'backup_failed') });
    setFlash(event.cookies, 'success', 'backup_created');
    redirect(303, '/admin/backup');
  },

  restore: async (event) => {
    const sent = await send(event, 'POST', `/backups/${file(await event.request.formData())}/restore`);
    if (!sent.ok) return fail(sent.status, { flash: failure(sent, 'restore_failed') });
    setFlash(event.cookies, 'success', 'backup_restored');
    redirect(303, '/admin/backup');
  },

  delete: async (event) => {
    const sent = await send(event, 'DELETE', `/backups/${file(await event.request.formData())}`);
    if (!sent.ok) return fail(sent.status, { flash: failure(sent, 'backup_not_found') });
    setFlash(event.cookies, 'success', 'backup_deleted');
    redirect(303, '/admin/backup');
  },
};
