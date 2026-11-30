<script lang="ts">
  import { untrack } from 'svelte';

  import type { Key } from '#lib/i18n/index.js';
  import { t } from '#lib/t.svelte.js';
  import { COLOR_KEYS, DEFAULT_THEME, THEMES, deriveTokens, type ColorKey, type Colors } from '#lib/themes.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const saved = $derived(data.saved);

  /** What the form shows for a theme: its defaults, with the saved colours laid over if it is the saved one. */
  function colorsOf(name: string): Colors {
    const base = THEMES[name in THEMES ? name : DEFAULT_THEME]!.colors;
    const over = name === 'custom' ? saved.custom : name === saved.name ? saved.colors : {};
    return { ...base, ...over };
  }
  const effectOf = (name: string, key: 'typing_speed' | 'particle_count'): number =>
    (name === saved.name ? saved.effects[key] : undefined) ?? THEMES[name]?.[key] ?? 0;

  let selected = $state(untrack(() => saved.name));
  let colors = $state(untrack(() => colorsOf(saved.name)));
  let typingSpeed = $state(untrack(() => effectOf(saved.name, 'typing_speed')));
  let particleCount = $state(untrack(() => effectOf(saved.name, 'particle_count')));
  const animated = $derived(selected !== 'custom' && !!THEMES[selected]?.animated);

  function select(name: string): void {
    selected = name;
    colors = colorsOf(name);
    typingSpeed = effectOf(name, 'typing_speed');
    particleCount = effectOf(name, 'particle_count');
  }

  function typed(key: ColorKey, event: Event): void {
    const value = (event.currentTarget as HTMLInputElement).value.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(value)) colors[key] = value; // an unfinished value changes nothing
  }

  // The page itself is the preview: the chosen colours are put on the document while the form is open.
  $effect(() => {
    const root = document.documentElement;
    const tokens = deriveTokens(colors);
    for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
    return () => {
      for (const name of Object.keys(tokens)) root.style.removeProperty(name);
    };
  });

  // Each card shows its theme's colours; set through the style object (the CSP allows no style attribute).
  function swatch(node: HTMLElement, name: string): void {
    const c = name === 'custom' ? colorsOf('custom') : THEMES[name]!.colors;
    node.style.background = `linear-gradient(90deg, ${c.color_navbar} 0 34%, ${c.color_bg} 34% 67%, ${c.color_accent} 67%)`;
  }

  const cards = [...Object.keys(THEMES), 'custom'];
  const label = (name: string) => (name === 'custom' ? t('custom_colors') : t(`theme_${name}` as Key));
</script>

<!-- A plain form post: a new theme changes the page's frame (stylesheet, body class), which a full load redraws. -->
<form id="themeForm" method="post" action="?/save">
  <h2>{t('theme_select')}</h2>
  <div class="cards">
    {#each cards as name (name)}
      <label class="theme-card" data-theme={name} class:chosen={selected === name}>
        <div class="preview" use:swatch={name}></div>
        <span class="name">
          <input
            type="radio"
            name="theme_name"
            id="theme_{name}"
            value={name}
            checked={selected === name}
            onchange={() => select(name)}
          />
          {label(name)}{#if THEMES[name]?.animated}<span class="muted"> ({t('animated')})</span>{/if}
        </span>
      </label>
    {/each}
  </div>

  <h2>{t('theme_colors')}</h2>
  <div class="colors">
    {#each COLOR_KEYS as key (key)}
      <div class="color">
        <label for={key} id="label-{key}">{t(key)}</label>
        <div class="pair">
          <input type="color" id={key} name={key} bind:value={colors[key]} />
          <input
            type="text"
            class="color-hex"
            data-for={key}
            value={colors[key]}
            oninput={(event) => typed(key, event)}
            maxlength="7"
            autocomplete="off"
            spellcheck="false"
            aria-label={t('hex_value')}
            aria-describedby="label-{key}"
          />
        </div>
      </div>
    {/each}
  </div>

  <div id="effectsSection" hidden={!animated}>
    <h2>{t('theme_effects')}</h2>
    <div class="colors">
      <div class="color">
        <label for="typing_speed">{t('typing_speed')}</label>
        <input type="number" id="typing_speed" name="typing_speed" min="0" max="200" bind:value={typingSpeed} />
        <p class="help">{t('typing_speed_help')} (ms)</p>
      </div>
      <div class="color">
        <label for="particle_count">{t('particle_count')}</label>
        <input type="number" id="particle_count" name="particle_count" min="0" max="200" bind:value={particleCount} />
        <p class="help">{t('particle_count_help')}</p>
      </div>
    </div>
  </div>

  <div class="buttons">
    <button class="btn" type="submit">{t('save')}</button>
    {#if saved.name !== 'custom'}
      <!-- Resets the saved theme, whichever card is selected. -->
      <button class="btn btn-outline" type="submit" formaction="?/reset" formnovalidate>{t('reset_defaults')}</button>
    {/if}
  </div>
</form>

<style>
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: 0.6rem;
    margin-bottom: 1.6rem;
  }

  .theme-card {
    display: block;
    margin: 0;
    border: 2px solid var(--c-border);
    border-radius: var(--radius);
    background: var(--c-card);
    font-weight: 400;
    overflow: hidden;
    cursor: pointer;
  }

  .theme-card.chosen {
    border-color: var(--accent-text);
  }

  .preview {
    height: 2.6rem;
    border-bottom: 1px solid var(--c-border);
  }

  .name {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding: 0.5rem 0.7rem;
  }

  input[type='radio'] {
    min-height: 0;
    width: 1.1rem;
    height: 1.1rem;
    margin: 0;
  }

  .colors {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
    gap: 0.9rem;
    margin-bottom: 1.6rem;
  }

  .pair {
    display: flex;
    gap: 0.4rem;
  }

  input[type='color'] {
    width: 3.2rem;
    padding: 0.2rem;
  }

  .color-hex {
    width: 7rem;
    font-family: var(--font-mono);
  }

  .color input[type='number'] {
    width: 7rem;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }
</style>
