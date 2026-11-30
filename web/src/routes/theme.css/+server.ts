import { resolveTheme, themeCss } from '#lib/themes.js';

import type { RequestHandler } from './$types';

/** The theme's colours as custom properties. Pages link it as /theme.css?v=<hash of the colours>: a
 * changed theme is a new address, so this answer may be kept for good. */
export const GET: RequestHandler = ({ locals, url }) =>
  new Response(themeCss(resolveTheme(locals.site.theme)), {
    headers: {
      'content-type': 'text/css; charset=utf-8',
      'cache-control': url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'no-cache',
    },
  });
