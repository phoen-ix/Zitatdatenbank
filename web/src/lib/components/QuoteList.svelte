<script lang="ts">
  import QuoteCard from '#lib/components/QuoteCard.svelte';
  import type { Quote } from '#lib/server/api.js';
  import { t } from '#lib/t.svelte.js';

  let { quotes, empty = 'no_quotes_found' }: { quotes: Quote[]; empty?: 'no_quotes_found' | 'no_results' } = $props();
</script>

{#if quotes.length}
  <div class="quote-list">
    {#each quotes as quote (quote.id)}
      <QuoteCard {quote} />
    {/each}
  </div>
{:else}
  <p class="notice">{t(empty)}</p>
{/if}
