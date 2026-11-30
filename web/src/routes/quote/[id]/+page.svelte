<script lang="ts">
  import QuoteCard from '#lib/components/QuoteCard.svelte';
  import { t } from '#lib/t.svelte.js';
  import { authorUrl, excerpt, quoteUrl } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const quote = $derived(data.quote);
</script>

<p><a href="/browse">← {t('back_to_browse')}</a></p>
<h1 class="visually-hidden">{t('quote_by', { name: quote.author?.name ?? t('unknown_author') })}</h1>

<QuoteCard {quote} featured details={false} />

<p class="muted">{t('id')} {quote.id}{quote.source ? ` · ${t('source')}: ${quote.source}` : ''}</p>

{#if quote.author && quote.related?.length}
  <section aria-labelledby="more">
    <h2 id="more">{t('more_by_author')} {quote.author.name}</h2>
    <ul class="related">
      {#each quote.related as other (other.id)}
        <li><a href={quoteUrl(other.id)} lang={other.language}>{excerpt(other.text, 150)}</a></li>
      {/each}
    </ul>
    <p><a href={authorUrl(quote.author)}>{t('quotes_by', { name: quote.author.name })} →</a></p>
  </section>
{/if}

<style>
  .related {
    margin: 0 0 1rem;
    padding: 0;
    list-style: none;
  }

  .related li {
    padding: 0.6rem 0;
    border-bottom: 1px solid var(--c-border);
    font-family: var(--font-quote);
  }

  .related a {
    color: var(--text);
    text-decoration: none;
  }

  .related a:hover {
    color: var(--link);
  }
</style>
