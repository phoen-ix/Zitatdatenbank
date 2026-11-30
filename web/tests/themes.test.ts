import { describe, expect, it } from 'vitest';

import {
  COLOR_KEYS,
  THEMES,
  contrast,
  deriveTokens,
  onColor,
  readable,
  resolveTheme,
  themeCss,
  themeVersion,
} from '#lib/themes.js';

describe('the theme registry', () => {
  it('has 5 colour schemes and 9 animated themes, each with all 11 colours', () => {
    const names = Object.keys(THEMES);
    expect(names.filter((name) => !THEMES[name]!.animated)).toEqual(['klassisch', 'modern', 'dunkel', 'wald', 'ozean']);
    expect(names.filter((name) => THEMES[name]!.animated)).toHaveLength(9);
    for (const theme of Object.values(THEMES)) {
      expect(Object.keys(theme.colors)).toEqual([...COLOR_KEYS]);
      for (const color of Object.values(theme.colors)) expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('gives every animated theme a typing speed and a cursor, and particles their kind', () => {
    for (const [name, theme] of Object.entries(THEMES)) {
      if (!theme.animated) continue;
      expect(theme.typing_speed, name).toBeGreaterThan(0);
      expect(theme.cursor, name).toBeTruthy();
      expect(!!theme.particle, name).toBe((theme.particle_count ?? 0) > 0);
    }
  });
});

describe('contrast', () => {
  it('measures as WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contrast('#c9a96e', '#ffffff')).toBeCloseTo(2.24, 2); // the old default accent on a card
    expect(onColor('#c9a96e')).toBe('#000000');
    expect(onColor('#6b4c3b')).toBe('#ffffff');
  });

  it('leaves a readable colour alone and moves an unreadable one just far enough', () => {
    expect(readable('#000000', ['#ffffff'], 4.5)).toBe('#000000');
    const fixed = readable('#c9a96e', ['#ffffff', '#faf6f0'], 4.5);
    expect(fixed).not.toBe('#c9a96e');
    expect(contrast(fixed, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fixed, '#faf6f0')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fixed, '#ffffff')).toBeLessThan(6.5); // not simply black
    const light = readable('#333366', ['#111122'], 4.5); // on a dark surface it goes lighter
    expect(contrast(light, '#111122')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('what a theme is drawn with', () => {
  it.each(Object.keys(THEMES))('%s: text, links, muted text, buttons and borders are readable', (name) => {
    const c = THEMES[name]!.colors;
    const t = deriveTokens(c);
    for (const surface of [c.color_bg, c.color_card_bg]) {
      expect(contrast(t['--text'], surface), 'text').toBeGreaterThanOrEqual(7);
      expect(contrast(t['--link'], surface), 'link').toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['--muted'], surface), 'muted').toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['--accent-text'], surface), 'accent text').toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['--control-border'], surface), 'control border').toBeGreaterThanOrEqual(3);
      expect(contrast(t['--focus'], surface), 'focus ring').toBeGreaterThanOrEqual(3);
    }
    expect(contrast(t['--muted'], c.color_footer_bg), 'muted on the footer').toBeGreaterThanOrEqual(4.5);
    expect(contrast(t['--on-accent'], c.color_accent), 'button text').toBeGreaterThanOrEqual(4.5);
    expect(contrast(t['--on-navbar'], c.color_navbar), 'navbar text').toBeGreaterThanOrEqual(4.5);
    // The surfaces are the admin's colours, untouched: a page shows exactly what was picked.
    expect([t['--c-navbar'], t['--c-bg'], t['--c-card'], t['--c-accent']]).toEqual([
      c.color_navbar,
      c.color_bg,
      c.color_card_bg,
      c.color_accent,
    ]);
  });

  it('stays readable with colours nobody would pick', () => {
    const grey = Object.fromEntries(
      COLOR_KEYS.map((key) => [key, '#808080']),
    ) as (typeof THEMES)['klassisch']['colors'];
    const t = deriveTokens(grey);
    expect(contrast(t['--text'], '#808080')).toBeGreaterThan(5); // 7:1 does not exist against mid-grey: the best there is
    expect(contrast(t['--link'], '#808080')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('resolveTheme', () => {
  it('lays the saved overrides over the defaults', () => {
    const theme = resolveTheme({ name: 'kosmos', colors: { color_navbar: '#123456' }, effects: { particle_count: 7 } });
    expect(theme.colors.color_navbar).toBe('#123456');
    expect(theme.colors.color_bg).toBe(THEMES.kosmos!.colors.color_bg);
    expect([theme.bodyClass, theme.particle_count, theme.typing_speed, theme.particle]).toEqual([
      'theme-kosmos',
      7,
      22,
      'star',
    ]);
  });

  it('draws a static theme without effects and "custom" as the default theme in other colours', () => {
    expect(resolveTheme({ name: 'wald', colors: {}, effects: { typing_speed: 30 } })).toMatchObject({
      bodyClass: '',
      typing_speed: 0,
      particle_count: 0,
    });
    const custom = resolveTheme({ name: 'custom', colors: { color_bg: '#101010' }, effects: {} });
    expect([custom.name, custom.bodyClass, custom.colors.color_bg, custom.colors.color_navbar]).toEqual([
      'custom',
      '',
      '#101010',
      THEMES.klassisch!.colors.color_navbar,
    ]);
  });

  it('falls back to the default theme for an unknown name and ignores what is not a colour', () => {
    const theme = resolveTheme({ name: 'gone', colors: { color_bg: 'url(x)' }, effects: {} });
    expect([theme.name, theme.colors.color_bg]).toEqual(['klassisch', THEMES.klassisch!.colors.color_bg]);
  });

  it('can switch typing and particles off', () => {
    const theme = resolveTheme({ name: 'feuer', colors: {}, effects: { typing_speed: 0, particle_count: 0 } });
    expect([theme.typing_speed, theme.particle_count]).toEqual([0, 0]);
  });
});

describe('the theme stylesheet', () => {
  it('is one :root rule of custom properties, with nothing but colours in it', () => {
    const css = themeCss(resolveTheme({ name: 'dunkel', colors: {}, effects: {} }));
    expect(css).toMatch(/^:root\{(--[a-z-]+:#[0-9a-f]{6};)+color-scheme:dark\}\n$/);
    expect(css).toContain('--c-bg:#181825');
  });

  it('has a version that changes with a colour and with the theme', () => {
    const version = (name: string, colors = {}) => themeVersion(resolveTheme({ name, colors, effects: {} }));
    expect(version('wald')).toBe(version('wald'));
    expect(version('wald')).not.toBe(version('ozean'));
    expect(version('wald')).not.toBe(version('wald', { color_link: '#000000' }));
    expect(version('wald')).toMatch(/^[0-9a-z]+$/);
  });
});
