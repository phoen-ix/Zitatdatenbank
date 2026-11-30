import { fail, redirect } from '@sveltejs/kit';

import { translate } from '#lib/i18n/index.js';
import { failure, send } from '#lib/server/admin.js';
import { api } from '#lib/server/api.js';
import { setFlash } from '#lib/server/flash.js';
import { text } from '#lib/server/form.js';
import { COLOR_KEYS, DEFAULT_THEME, EFFECT_KEYS, THEMES, type Colors, type SavedTheme } from '#lib/themes.js';

import type { Actions, PageServerLoad } from './$types';

type Saved = SavedTheme & { custom: Partial<Colors> };
const HEX = /^#[0-9a-f]{6}$/i;

export const load: PageServerLoad = async (event) => {
  const saved = await api<Saved>(event, '/api/v1/admin/theme');
  const { lang, site } = event.locals;
  return { saved, seo: { title: `${translate(lang, 'settings_themes')} - ${site.site_name}`, noindex: true } };
};

export const actions: Actions = {
  /** The chosen theme with what differs from its defaults: its colours, and for an animated theme its
   * effect values. "custom" (the default theme in the admin's own colours) sends every colour. */
  save: async (event) => {
    const form = await event.request.formData();
    const name = text(form, 'theme_name');
    if (name !== 'custom' && !(name in THEMES))
      return fail(422, { flash: { type: 'error' as const, key: 'internal_error' as const } });
    const base = THEMES[name === 'custom' ? DEFAULT_THEME : name]!;
    const colors: Record<string, string> = {};
    for (const key of COLOR_KEYS) {
      const value = text(form, key).toLowerCase();
      if (HEX.test(value) && (name === 'custom' || value !== base.colors[key])) colors[key] = value;
    }
    const effects: Record<string, number> = {};
    if (name !== 'custom' && base.animated) {
      for (const key of EFFECT_KEYS) {
        const value = Number(text(form, key));
        if (text(form, key) !== '' && Number.isInteger(value) && value >= 0 && value !== base[key])
          effects[key] = value;
      }
    }
    const sent = await send(event, 'PUT', '/theme', { json: { name, colors, effects } });
    if (!sent.ok) return fail(sent.status, { flash: failure(sent) });
    setFlash(event.cookies, 'success', 'settings_saved');
    redirect(303, '/admin/settings/themes');
  },

  /** The saved theme back to its defaults: never a theme that is only selected in the form. */
  reset: async (event) => {
    const sent = await send(event, 'DELETE', '/theme');
    if (!sent.ok) return fail(sent.status, { flash: failure(sent) });
    setFlash(event.cookies, 'success', 'settings_saved');
    redirect(303, '/admin/settings/themes');
  },
};
