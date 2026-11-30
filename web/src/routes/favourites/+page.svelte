<script lang="ts">
  import QuoteList from '#lib/components/QuoteList.svelte';
  import { favourites } from '#lib/favourites.svelte.js';
  import type { Quote, QuoteList as Quotes } from '#lib/server/api.js';
  import { t } from '#lib/t.svelte.js';

  /* The saved quotes live in this browser only: the page asks the public API for them by id. */
  let loaded = $state<Quote[] | null>(null);

  $effect(() => {
    if (!favourites.ready) return;
    const ids = favourites.ids.slice(0, 100);
    if (!ids.length) {
      loaded = [];
      return;
    }
    let stale = false;
    void fetch(`/api/v1/quotes?ids=${ids.join(',')}`)
      .then((response) => (response.ok ? (response.json() as Promise<Quotes>) : null))
      .then((list) => {
        if (stale || !list) return;
        loaded = list.items;
        favourites.keep([...list.items.map((quote) => quote.id), ...favourites.ids.slice(100)]); // deleted quotes go
      });
    return () => {
      stale = true;
    };
  });

  // A quote un-saved here leaves the list at once, without asking the server again.
  const quotes = $derived(loaded?.filter((quote) => favourites.has(quote.id)) ?? null);
</script>

<h1>{t('favourites_title')}</h1>
<p class="muted">{t('favourites_note')}</p>

{#if quotes === null}
  <p class="muted" aria-busy="true">…</p>
{:else if quotes.length}
  <QuoteList {quotes} />
{:else}
  <p class="notice">{t('favourites_empty')}</p>
{/if}
