import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';

import { preferred, type Lang } from '#lib/i18n/index.js';
import { SESSION, call, loginUrl, type Site } from '#lib/server/api.js';
import { setFlash } from '#lib/server/flash.js';
import { resolveTheme, themeVersion } from '#lib/themes.js';

const SECURE = process.env.SESSION_COOKIE_SECURE !== 'false';
if (!SECURE) {
  console.warn(
    'SESSION_COOKIE_SECURE=false: the session cookie also goes over plain HTTP. ' +
      'Use this only on a trusted network; behind HTTPS leave it at true.',
  );
}

/** The cookie the admin's token lives in. */
export const sessionCookie = { path: '/', httpOnly: true, sameSite: 'lax', secure: SECURE } as const;

const FALLBACK: Site = {
  site_name: 'Zitatdatenbank',
  quotes_per_page: 20,
  theme: { name: 'klassisch', colors: {}, effects: {} },
  totals: { quotes: 0, authors: 0, tags: 0, languages: {} },
};
/** What the API last said about the site: an error page is still drawn in the site's theme when it is down. */
let lastSite = FALLBACK;

/** schema.org data as a data block for <head>. `<` is written as \u003c: no text in it can end the block. */
const jsonLd = (data: unknown): string =>
  data ? `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>` : '';

// Answered by the API itself, passed through as they are: they need neither the site's settings nor a session.
const PASSTHROUGH = /^\/(api\/|health$)/;

export const handle: Handle = async ({ event, resolve }) => {
  const cookieLang = event.cookies.get('lang');
  const lang: Lang =
    cookieLang === 'de' || cookieLang === 'en' ? cookieLang : preferred(event.request.headers.get('accept-language'));
  event.locals.lang = lang;
  event.locals.site = lastSite;
  event.locals.admin = null;

  if (!PASSTHROUGH.test(event.url.pathname)) {
    try {
      const response = await call(event, '/api/v1/site');
      if (response.ok) event.locals.site = lastSite = (await response.json()) as Site;
      if (event.cookies.get(SESSION)) {
        const me = await call(event, '/api/v1/auth/me');
        if (me.ok) event.locals.admin = ((await me.json()) as { username: string }).username;
        else if (me.status === 401) event.cookies.delete(SESSION, { path: '/' });
      }
    } catch {
      // The API is unreachable: the page's own request to it becomes the 503 page.
    }
  }

  // The one guard for everything under /admin: pages, form actions and endpoints alike.
  if (event.route.id?.startsWith('/admin') && !event.locals.admin) {
    setFlash(event.cookies, 'error', 'login_required');
    redirect(303, loginUrl(event));
  }

  const theme = resolveTheme(event.locals.site.theme);
  const response = await resolve(event, {
    transformPageChunk: ({ html }) =>
      html
        .replace('%lang%', lang)
        .replace('%motion%', event.cookies.get('motion') === 'off' ? 'data-motion="off"' : '')
        .replace('%theme.class%', theme.bodyClass)
        .replace('%theme.color%', theme.colors.color_navbar)
        .replace('%theme.version%', themeVersion(theme))
        .replace('%jsonld%', jsonLd(event.locals.jsonLd)),
  });
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // A page depends on the visitor (language, signed in or not) and on the theme of the moment.
  if (response.headers.get('content-type')?.startsWith('text/html') && !response.headers.has('cache-control')) {
    response.headers.set('Cache-Control', 'private, no-cache');
  }
  return response;
};
