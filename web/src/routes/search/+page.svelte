<script lang="ts">
  import { page } from '$app/state';

  import Pagination from '#lib/components/Pagination.svelte';
  import QuoteList from '#lib/components/QuoteList.svelte';
  import { n, t } from '#lib/t.svelte.js';
  import { authorUrl, tagUrl, withQuery } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  /** This search with some parameters changed (and the page number forgotten unless given). */
  const href = (change: Record<string, string | number | null>): string =>
    withQuery('/search', { ...Object.fromEntries(page.url.searchParams), page: null, ...change });
  const send = (event: Event) => (event.currentTarget as HTMLSelectElement).form?.requestSubmit();
</script>

<h1>
  {#if data.q}{t('search_results_for')} "{data.q}"{:else}{t('nav_search')}{/if}
</h1>

{#if data.q}
  <form class="toolbar" method="get" action="/search">
    <input type="hidden" name="q" value={data.q} />
    {#if data.within.author}<input type="hidden" name="author" value={data.within.author.id} />{/if}
    {#if data.within.tag}<input type="hidden" name="tag" value={data.within.tag.id} />{/if}
    <div>
      <label for="language">{t('language')}</label>
      <select id="language" name="language" onchange={send}>
        <option value="" selected={!data.language}>{t('language_all')}</option>
        <option value="de" selected={data.language === 'de'}>{t('language_de')}</option>
        <option value="en" selected={data.language === 'en'}>{t('language_en')}</option>
      </select>
    </div>
    <noscript><button class="btn btn-outline" type="submit">{t('go')}</button></noscript>
    {#if data.within.author}
      <a class="tag" href={href({ author: null })}>{t('author')}: {data.within.author.name} ×</a>
    {/if}
    {#if data.within.tag}
      <a class="tag" href={href({ tag: null })}>{t('tag')}: {data.within.tag.name} ×</a>
    {/if}
    {#if data.result?.total}
      <span class="count">
        {data.result.total > 1000 ? t('results_over', { n: n(1000) }) : t('results_count', { n: n(data.result.total) })}
      </span>
    {/if}
  </form>
{/if}

{#if data.tooBroad}
  <p class="notice">{t('search_too_broad')}</p>
{:else if data.result}
  {#each [{ title: t('matching_authors'), items: data.result.authors, url: authorUrl }, { title: t('matching_tags'), items: data.result.tags, url: tagUrl }] as group (group.title)}
    {#if group.items.length}
      <section class="names" aria-label={group.title}>
        <h2 class="eyebrow">{group.title}</h2>
        <ul class="tags">
          {#each group.items as item (item.id)}
            <li>
              <a class="tag" href={group.url(item)}>{item.name}<span class="count">{n(item.quote_count)}</span></a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/each}
  <QuoteList quotes={data.result.items} empty="no_results" />
  <Pagination
    page={data.result.page}
    pages={data.result.pages}
    href={(number: number) => href({ page: number > 1 ? number : null })}
  />
{/if}

<style>
  .names {
    margin: 0 0 1.2rem;
  }

  .names .tags {
    margin-top: 0.2rem;
  }
</style>
