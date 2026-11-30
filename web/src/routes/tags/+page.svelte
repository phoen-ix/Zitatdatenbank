<script lang="ts">
  import Pagination from '#lib/components/Pagination.svelte';
  import { n, t } from '#lib/t.svelte.js';
  import { tagUrl } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<h1>{t('all_tags')} <span class="muted">({n(data.tags.total)})</span></h1>

{#if data.tags.items.length}
  <ul class="name-grid">
    {#each data.tags.items as tag (tag.id)}
      <li><a href={tagUrl(tag)}>{tag.name}<span class="count">{n(tag.quote_count)}</span></a></li>
    {/each}
  </ul>
{:else}
  <p class="notice">{t('no_results')}</p>
{/if}
<Pagination page={data.tags.page} pages={data.tags.pages} href={(page) => `/tags?page=${page}`} />
