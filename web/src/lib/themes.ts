/* The themes: 5 colour schemes and 9 animated ones. A theme is its 11 colours (the admin can change
 * each), and for an animated one its effects; everything else a page needs is derived (deriveTokens),
 * so text stays readable whatever colours are chosen. The effects themselves are CSS (css/themes.css,
 * scoped by the body class `theme-<name>`); only what scripts need is data here. */

export const COLOR_KEYS = [
  'color_navbar',
  'color_bg',
  'color_text',
  'color_accent',
  'color_card_bg',
  'color_footer_bg',
  'color_link',
  'color_muted',
  'color_border',
  'color_card_header_bg',
  'color_input_bg',
] as const;
export const EFFECT_KEYS = ['typing_speed', 'particle_count'] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
export type EffectKey = (typeof EFFECT_KEYS)[number];
export type Colors = Record<ColorKey, string>;

export interface ThemeDefinition {
  label: string;
  colors: Colors;
  animated: boolean;
  /** Milliseconds per typed character; 0 = no typing. */
  typing_speed?: number;
  /** How many bubbles, stars or embers. */
  particle_count?: number;
  /** What blinks at the end of the text while it is typed. */
  cursor?: string;
  particle?: 'bubble' | 'star' | 'ember';
  /** Typing rests a little after a space, a comma and a full stop. */
  pauses?: boolean;
}

export const DEFAULT_THEME = 'klassisch';

export const THEMES: Record<string, ThemeDefinition> = {
  klassisch: {
    label: 'Klassisch',
    colors: {
      color_navbar: '#6b4c3b',
      color_bg: '#faf6f0',
      color_text: '#3e2c1c',
      color_accent: '#c9a96e',
      color_card_bg: '#ffffff',
      color_footer_bg: '#f0ebe3',
      color_link: '#8b6914',
      color_muted: '#8a7a6a',
      color_border: '#e0d6c8',
      color_card_header_bg: '#f5ede0',
      color_input_bg: '#ffffff',
    },
    animated: false,
  },
  modern: {
    label: 'Modern',
    colors: {
      color_navbar: '#2563eb',
      color_bg: '#ffffff',
      color_text: '#1e293b',
      color_accent: '#3b82f6',
      color_card_bg: '#f8fafc',
      color_footer_bg: '#f1f5f9',
      color_link: '#2563eb',
      color_muted: '#64748b',
      color_border: '#e2e8f0',
      color_card_header_bg: '#f1f5f9',
      color_input_bg: '#ffffff',
    },
    animated: false,
  },
  dunkel: {
    label: 'Dunkel',
    colors: {
      color_navbar: '#1e1e2e',
      color_bg: '#181825',
      color_text: '#cdd6f4',
      color_accent: '#89b4fa',
      color_card_bg: '#313244',
      color_footer_bg: '#11111b',
      color_link: '#89b4fa',
      color_muted: '#888899',
      color_border: '#444466',
      color_card_header_bg: '#3a3a4a',
      color_input_bg: '#313244',
    },
    animated: false,
  },
  wald: {
    label: 'Wald',
    colors: {
      color_navbar: '#2d6a4f',
      color_bg: '#f0f7f4',
      color_text: '#1b4332',
      color_accent: '#52b788',
      color_card_bg: '#ffffff',
      color_footer_bg: '#d8f3dc',
      color_link: '#40916c',
      color_muted: '#5a8a6a',
      color_border: '#c8e6d0',
      color_card_header_bg: '#e8f5ec',
      color_input_bg: '#ffffff',
    },
    animated: false,
  },
  ozean: {
    label: 'Ozean',
    colors: {
      color_navbar: '#0077b6',
      color_bg: '#f0f8ff',
      color_text: '#023e58',
      color_accent: '#00b4d8',
      color_card_bg: '#ffffff',
      color_footer_bg: '#caf0f8',
      color_link: '#0096c7',
      color_muted: '#4a7a8a',
      color_border: '#b8e0f0',
      color_card_header_bg: '#e0f4ff',
      color_input_bg: '#ffffff',
    },
    animated: false,
  },
  hacker: {
    label: 'Hacker Terminal',
    colors: {
      color_navbar: '#0a0a0a',
      color_bg: '#0d0d0d',
      color_text: '#00ff41',
      color_accent: '#00ff41',
      color_card_bg: '#0a0f0a',
      color_footer_bg: '#050505',
      color_link: '#00ff41',
      color_muted: '#00dd44',
      color_border: '#003300',
      color_card_header_bg: '#0a0f0a',
      color_input_bg: '#0a0f0a',
    },
    animated: true,
    typing_speed: 18,
    particle_count: 0,
    cursor: '█',
  },
  typewriter: {
    label: 'Schreibmaschine',
    colors: {
      color_navbar: '#3c3028',
      color_bg: '#f5f0e1',
      color_text: '#2c2416',
      color_accent: '#8b4513',
      color_card_bg: '#faf5e8',
      color_footer_bg: '#ede6d3',
      color_link: '#8b4513',
      color_muted: '#6a5a4a',
      color_border: '#d4c9b4',
      color_card_header_bg: '#f0e8d8',
      color_input_bg: '#faf5e8',
    },
    animated: true,
    typing_speed: 45,
    particle_count: 0,
    cursor: '|',
    pauses: true,
  },
  neon: {
    label: 'Neon Glow',
    colors: {
      color_navbar: '#0a001a',
      color_bg: '#0a001a',
      color_text: '#e0d0ff',
      color_accent: '#ff00ff',
      color_card_bg: '#120025',
      color_footer_bg: '#05000d',
      color_link: '#00ffff',
      color_muted: '#c0a0e0',
      color_border: '#330033',
      color_card_header_bg: '#150030',
      color_input_bg: '#120025',
    },
    animated: true,
    typing_speed: 22,
    particle_count: 0,
    cursor: '█',
  },
  pergament: {
    label: 'Pergament',
    colors: {
      color_navbar: '#5c3d2e',
      color_bg: '#f0e4c8',
      color_text: '#3b2a1a',
      color_accent: '#8b5e3c',
      color_card_bg: '#f5edd4',
      color_footer_bg: '#e0d4b4',
      color_link: '#8b5e3c',
      color_muted: '#6a5040',
      color_border: '#c4a97d',
      color_card_header_bg: '#ede4cc',
      color_input_bg: '#f5edd4',
    },
    animated: true,
    typing_speed: 25,
    particle_count: 0,
    cursor: '✎',
  },
  vaporwave: {
    label: 'Vaporwave',
    colors: {
      color_navbar: '#1a0033',
      color_bg: '#1a0a2e',
      color_text: '#ff71ce',
      color_accent: '#01cdfe',
      color_card_bg: '#1e0e38',
      color_footer_bg: '#110822',
      color_link: '#01cdfe',
      color_muted: '#c080d0',
      color_border: '#2a1050',
      color_card_header_bg: '#200e40',
      color_input_bg: '#1e0e38',
    },
    animated: true,
    typing_speed: 20,
    particle_count: 0,
    cursor: '_',
  },
  aurora: {
    label: 'Nordlichter',
    colors: {
      color_navbar: '#0b132b',
      color_bg: '#0b132b',
      color_text: '#c8e6f0',
      color_accent: '#5ce0d8',
      color_card_bg: '#111d3a',
      color_footer_bg: '#080e20',
      color_link: '#5ce0d8',
      color_muted: '#90c0d0',
      color_border: '#1a3040',
      color_card_header_bg: '#0f1932',
      color_input_bg: '#0b132b',
    },
    animated: true,
    typing_speed: 25,
    particle_count: 0,
    cursor: '█',
  },
  unterwasser: {
    label: 'Unterwasser',
    colors: {
      color_navbar: '#003049',
      color_bg: '#001828',
      color_text: '#b0e0f0',
      color_accent: '#00b4d8',
      color_card_bg: '#002040',
      color_footer_bg: '#001018',
      color_link: '#00b4d8',
      color_muted: '#80b8d0',
      color_border: '#003050',
      color_card_header_bg: '#002446',
      color_input_bg: '#002040',
    },
    animated: true,
    typing_speed: 30,
    particle_count: 15,
    cursor: '~',
    particle: 'bubble',
  },
  kosmos: {
    label: 'Kosmos',
    colors: {
      color_navbar: '#0a0015',
      color_bg: '#060010',
      color_text: '#d0c0f0',
      color_accent: '#b088f9',
      color_card_bg: '#0e0020',
      color_footer_bg: '#040008',
      color_link: '#b088f9',
      color_muted: '#a098c8',
      color_border: '#1a0030',
      color_card_header_bg: '#0c001c',
      color_input_bg: '#0e0020',
    },
    animated: true,
    typing_speed: 22,
    particle_count: 80,
    cursor: '•',
    particle: 'star',
  },
  feuer: {
    label: 'Feuer',
    colors: {
      color_navbar: '#1a0800',
      color_bg: '#140600',
      color_text: '#ffd6a5',
      color_accent: '#ff6b35',
      color_card_bg: '#1e0a00',
      color_footer_bg: '#0a0300',
      color_link: '#ff8c00',
      color_muted: '#c0a880',
      color_border: '#301000',
      color_card_header_bg: '#230c00',
      color_input_bg: '#1e0a00',
    },
    animated: true,
    typing_speed: 20,
    particle_count: 20,
    cursor: '█',
    particle: 'ember',
  },
};

/** What the API stores: a theme's name with the colours and effect values that differ from its defaults.
 * For "custom" (the default theme in the admin's own colours) `colors` holds all the chosen ones. */
export interface SavedTheme {
  name: string;
  colors: Partial<Colors>;
  effects: Partial<Record<EffectKey, number>>;
}

export interface Theme {
  name: string;
  colors: Colors;
  /** `theme-<name>` for an animated theme, else empty: the hook the effect CSS hangs on. */
  bodyClass: string;
  typing_speed: number;
  particle_count: number;
  cursor: string;
  particle?: ThemeDefinition['particle'];
  pauses: boolean;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The theme a page is drawn with: the saved one's defaults with its overrides laid over. An unknown
 * name (a theme that no longer exists) is the default theme. */
export function resolveTheme(saved: SavedTheme): Theme {
  const custom = saved.name === 'custom';
  const name = custom || !(saved.name in THEMES) ? DEFAULT_THEME : saved.name;
  const base = THEMES[name]!;
  const colors = { ...base.colors };
  for (const key of COLOR_KEYS) {
    const chosen = saved.colors[key];
    if (chosen && HEX.test(chosen)) colors[key] = chosen;
  }
  const animated = base.animated && !custom;
  return {
    name: custom ? 'custom' : name,
    colors,
    bodyClass: animated ? `theme-${name}` : '',
    typing_speed: animated ? (saved.effects.typing_speed ?? base.typing_speed ?? 0) : 0,
    particle_count: animated ? (saved.effects.particle_count ?? base.particle_count ?? 0) : 0,
    cursor: base.cursor ?? '_',
    particle: animated ? base.particle : undefined,
    pauses: animated && !!base.pauses,
  };
}

type Rgb = [number, number, number];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: Rgb): string => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Black or white, whichever reads better on `background`. */
export const onColor = (background: string): string =>
  contrast('#ffffff', background) >= contrast('#000000', background) ? '#ffffff' : '#000000';

/** `color` moved towards black or white, as little as needed, until it has `ratio` against every
 * background. A colour that already has it is returned as it is. */
export function readable(color: string, backgrounds: string[], ratio: number): string {
  const worst = (c: string) => Math.min(...backgrounds.map((bg) => contrast(c, bg)));
  if (worst(color) >= ratio) return color;
  const from = rgb(color);
  let best = color;
  for (const target of [
    [0, 0, 0],
    [255, 255, 255],
  ] as Rgb[]) {
    for (let step = 1; step <= 20; step++) {
      const mixed = hex(from.map((v, i) => v + ((target[i]! - v) * step) / 20) as Rgb);
      if (worst(mixed) > worst(best)) best = mixed;
      if (worst(mixed) >= ratio) return mixed;
    }
  }
  return best; // no shade reaches the ratio on backgrounds this far apart: the closest one
}

/** Every CSS custom property of a theme: its 11 colours as given (`--c-*`), and the ones text and
 * controls are drawn with, each readable (WCAG AA) on the surfaces it appears on. */
export function deriveTokens(c: Colors) {
  const surfaces = [c.color_bg, c.color_card_bg];
  return {
    '--c-navbar': c.color_navbar,
    '--c-bg': c.color_bg,
    '--c-text': c.color_text,
    '--c-accent': c.color_accent,
    '--c-card': c.color_card_bg,
    '--c-footer': c.color_footer_bg,
    '--c-link': c.color_link,
    '--c-muted': c.color_muted,
    '--c-border': c.color_border,
    '--c-card-header': c.color_card_header_bg,
    '--c-input': c.color_input_bg,
    '--text': readable(c.color_text, [...surfaces, c.color_card_header_bg, c.color_input_bg], 7),
    '--link': readable(c.color_link, surfaces, 4.5),
    '--muted': readable(c.color_muted, [...surfaces, c.color_footer_bg, c.color_card_header_bg], 4.5),
    '--accent-text': readable(c.color_accent, surfaces, 4.5),
    '--on-accent': onColor(c.color_accent),
    '--on-navbar': onColor(c.color_navbar),
    '--control-border': readable(c.color_border, [...surfaces, c.color_input_bg], 3),
    '--focus': readable(c.color_accent, surfaces, 3), // on the navbar the ring is --on-navbar
    'color-scheme': luminance(c.color_bg) < 0.3 ? 'dark' : 'light',
  };
}

/** The stylesheet /theme.css serves for a theme. */
export const themeCss = (theme: Theme): string =>
  `:root{${Object.entries(deriveTokens(theme.colors))
    .map(([name, value]) => `${name}:${value}`)
    .join(';')}}\n`;

/** Short and stable for a theme's colours: the `v` of /theme.css?v=…, so a changed theme is a new URL. */
export function themeVersion(theme: Theme): string {
  let h = 2166136261;
  for (const ch of theme.name + COLOR_KEYS.map((key) => theme.colors[key]).join('')) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  }
  return (h >>> 0).toString(36);
}
