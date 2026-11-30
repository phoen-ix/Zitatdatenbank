import { redirect } from '@sveltejs/kit';

import { sameSiteReferrer } from '#lib/localPath.js';

import type { RequestHandler } from './$types';

/** Remembers the language and goes back to the page the visitor came from (on this site only).
 * A language the site does not speak changes nothing. */
export const GET: RequestHandler = ({ params, cookies, request, url }) => {
  if (params.lang === 'de' || params.lang === 'en') {
    cookies.set('lang', params.lang, { path: '/', httpOnly: true, sameSite: 'lax', secure: false, maxAge: 31536000 });
  }
  redirect(303, sameSiteReferrer(request.headers.get('referer'), url.origin) ?? '/');
};
