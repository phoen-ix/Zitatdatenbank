<script lang="ts">
  import ListFilters from '#lib/components/ListFilters.svelte';
  import Pager from '#lib/components/Pager.svelte';
  import QuoteList from '#lib/components/QuoteList.svelte';
  import ScopedSearch from '#lib/components/ScopedSearch.svelte';
  import { t } from '#lib/t.svelte.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<h1><span class="eyebrow">{t('author')}<span class="sep">:</span></span>{data.author.name}</h1>
<ScopedSearch name="author" id={data.author.id} />
<ListFilters language={data.language} sort={data.sort} total={data.list.total} />
<QuoteList quotes={data.list.items} />
<Pager prev={data.prev} next={data.next} />
