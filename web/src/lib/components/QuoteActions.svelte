<script lang="ts">
  import { onMount } from 'svelte';

  import { page } from '$app/state';

  import Icon from '#lib/components/Icon.svelte';
  import { favourites } from '#lib/favourites.svelte.js';
  import type { Quote } from '#lib/server/api.js';
  import { t } from '#lib/t.svelte.js';
  import { quoteUrl } from '#lib/urls.js';

  let { quote, details = true }: { quote: Quote; details?: boolean } = $props();

  let copied = $state(false);
  let canCopy = $state(false);
  let canShare = $state(false);
  onMount(() => {
    canCopy = !!navigator.clipboard; // absent over plain HTTP
    canShare = typeof navigator.share === 'function';
  });

  // `//` in a stored text is a line break; a copy gets clean lines.
  const text = $derived(
    quote.text
      .split('//')
      .map((line) => line.trim())
      .join('\n'),
  );
  // Who said it and, where known, where it is written.
  const author = $derived([quote.author?.name ?? t('unknown_author'), quote.citation].filter(Boolean).join(', '));
  const saved = $derived(favourites.has(quote.id));

  async function copy(): Promise<void> {
    await navigator.clipboard.writeText(`„${text}“ — ${author}`);
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }

  async function share(): Promise<void> {
    try {
      await navigator.share({
        title: quote.author?.name ?? t('unknown_author'),
        text: `„${text}“ — ${author}`,
        url: page.url.origin + quoteUrl(quote.id),
      });
    } catch {
      // the visitor closed the share sheet
    }
  }
</script>

<div class="quote-actions">
  <!-- Until the page is live these buttons can do nothing: they start disabled, never dead. -->
  <button type="button" class="btn btn-quiet" disabled={!canCopy} onclick={copy}>
    <Icon name={copied ? 'check' : 'copy'} />{copied ? t('copied') : t('copy')}
  </button>
  {#if canShare}
    <button type="button" class="btn btn-quiet" onclick={share}><Icon name="share" />{t('share')}</button>
  {/if}
  <button
    type="button"
    class="btn btn-quiet"
    aria-pressed={saved}
    disabled={!favourites.ready}
    onclick={() => favourites.toggle(quote.id)}
  >
    <Icon name="heart" filled={saved} />{saved ? t('favourite_remove') : t('favourite_add')}
  </button>
  {#if details}
    <span class="spacer"></span>
    <a class="btn btn-quiet" href={quoteUrl(quote.id)}>{t('quote_detail')}<Icon name="arrow" /></a>
  {/if}
</div>
