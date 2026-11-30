import { redirect } from '@sveltejs/kit';

import { SESSION, call } from '#lib/server/api.js';

import type { RequestHandler } from './$types';

/** Signs the admin out everywhere (the API ends every session of the account), then goes home. */
export const POST: RequestHandler = async (event) => {
  if (event.cookies.get(SESSION)) {
    await call(event, '/api/v1/auth/logout', { method: 'POST' }).catch(() => null);
    event.cookies.delete(SESSION, { path: '/' });
  }
  redirect(303, '/');
};
