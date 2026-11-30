<script lang="ts">
  import Pagination from '#lib/components/Pagination.svelte';
  import { n, t } from '#lib/t.svelte.js';
  import { authorUrl } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const href = (page: number) => `/authors?${data.letter ? `letter=${data.letter}&` : ''}page=${page}`;
</script>

<h1>{t('all_authors')} <span class="muted">({n(data.authors.total)})</span></h1>

<ul class="letters">
  <li><a href="/authors" aria-current={data.letter ? undefined : 'true'}>{t('all')}</a></li>
  {#each letters as letter (letter)}
    <li><a href="/authors?letter={letter}" aria-current={data.letter === letter ? 'true' : undefined}>{letter}</a></li>
  {/each}
</ul>

{#if data.authors.items.length}
  <ul class="name-grid">
    {#each data.authors.items as author (author.id)}
      <li><a href={authorUrl(author)}>{author.name}<span class="count">{n(author.quote_count)}</span></a></li>
    {/each}
  </ul>
{:else}
  <p class="notice">{t('no_results')}</p>
{/if}
<Pagination page={data.authors.page} pages={data.authors.pages} {href} />
