import { takeFlash } from '#lib/server/flash.js';
import { resolveTheme } from '#lib/themes.js';

import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, cookies, url }) => {
  const theme = resolveTheme(locals.site.theme);
  return {
    lang: locals.lang,
    admin: locals.admin,
    flash: takeFlash(cookies),
    site: { name: locals.site.site_name, totals: locals.site.totals },
    // What scripts need of the theme; its colours are /theme.css, its effects css/themes.css.
    theme: {
      animated: !!theme.bodyClass,
      typing_speed: theme.typing_speed,
      particle_count: theme.particle_count,
      cursor: theme.cursor,
      particle: theme.particle,
      pauses: theme.pauses,
    },
    motion: cookies.get('motion') !== 'off',
    origin: url.origin,
  };
};
