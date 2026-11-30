<script lang="ts">
  import ListFilters from '#lib/components/ListFilters.svelte';
  import Pager from '#lib/components/Pager.svelte';
  import QuoteList from '#lib/components/QuoteList.svelte';
  import { t } from '#lib/t.svelte.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<h1>{t('browse_quotes')}</h1>
<ListFilters language={data.language} sort={data.sort} total={data.list.total} />
<QuoteList quotes={data.list.items} />
<Pager prev={data.prev} next={data.next} />
