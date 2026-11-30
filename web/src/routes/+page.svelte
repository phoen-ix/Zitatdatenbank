<script lang="ts">
  import QuoteCard from '#lib/components/QuoteCard.svelte';
  import { n, t } from '#lib/t.svelte.js';
  import { tagUrl } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const totals = $derived(data.site.totals);
</script>

<h1 class="visually-hidden">{data.site.name}</h1>

{#if data.today}
  <section aria-labelledby="today">
    <h2 id="today" class="eyebrow">{t('quote_of_the_day')}</h2>
    <QuoteCard quote={data.today} featured />
  </section>
{/if}

<section aria-labelledby="random">
  <div class="card-header standalone">
    <h2 id="random">{t('random_quote')}</h2>
    <a class="btn btn-outline" href="/">{t('new_random')}</a>
  </div>
  {#if data.random}
    <QuoteCard quote={data.random} />
  {:else}
    <p class="notice">{t('no_quotes_found')}</p>
  {/if}
</section>

<section aria-label={t('site_title')}>
  <dl class="stats">
    <div class="stat">
      <dt>{t('total_quotes')}</dt>
      <dd>{n(totals.quotes)}</dd>
    </div>
    <div class="stat">
      <dt>{t('total_authors')}</dt>
      <dd>{n(totals.authors)}</dd>
    </div>
    <div class="stat">
      <dt>{t('total_tags')}</dt>
      <dd>{n(totals.tags)}</dd>
    </div>
  </dl>
  <div class="quick-links">
    <a class="btn btn-outline" href="/browse">{t('browse_quotes')}</a>
    <a class="btn btn-outline" href="/authors">{t('all_authors')}</a>
    <a class="btn btn-outline" href="/tags">{t('all_tags')}</a>
  </div>
</section>

{#if data.tags.length}
  <section aria-labelledby="top-tags">
    <h2 id="top-tags">{t('top_tags')}</h2>
    <ul class="tags">
      {#each data.tags as tag (tag.id)}
        <li><a class="tag" href={tagUrl(tag)}>{tag.name}<span class="count">{n(tag.quote_count)}</span></a></li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .standalone {
    margin: 0 0 0.6rem;
    padding: 0;
    background: none;
    border: 0;
  }

  .standalone h2 {
    font-size: 1.3rem;
  }
</style>
