import { fail, redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { localPath } from '#lib/localPath.js';
import { SESSION, call } from '#lib/server/api.js';
import { text } from '#lib/server/form.js';
import type { Flash } from '#lib/server/flash.js';

import { sessionCookie } from '../../hooks.server.js';
import type { Actions, PageServerLoad } from './$types';

/** After signing in: back to where the visitor was sent from, if that is a page of this site. */
const destination = (url: URL): string => localPath(url.searchParams.get('next')) ?? '/admin';

export const load: PageServerLoad = ({ locals, url }) => {
  if (locals.admin) redirect(303, destination(url));
  return { seo: { title: `${translate(locals.lang, 'login_title')} - ${locals.site.site_name}`, noindex: true } };
};

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const username = text(form, 'username').trim();
    const response = await call(event, '/api/v1/auth/login', {
      method: 'POST',
      json: { username, password: text(form, 'password') },
    });
    if (!response.ok) {
      // Too many failed sign-ins (429), or a wrong name or password: the form comes back with the name.
      const flash: Flash = { type: 'error', key: response.status === 429 ? 'rate_limited' : 'login_failed' };
      return fail(response.status === 429 ? 429 : 401, { username, flash });
    }
    const { token, expires } = (await response.json()) as { token: string; expires: number };
    event.cookies.set(SESSION, token, { ...sessionCookie, expires: new Date(expires * 1000) });
    redirect(303, destination(event.url));
  },
};
