<script lang="ts">
  import QuoteForm from '#lib/components/QuoteForm.svelte';
  import { t } from '#lib/t.svelte.js';

  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();
</script>

<h1>{t('add_quote')}</h1>
<QuoteForm values={form?.values ?? data.values} back={data.back} />
