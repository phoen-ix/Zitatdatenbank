<script lang="ts">
  import QuoteForm from '#lib/components/QuoteForm.svelte';
  import { t } from '#lib/t.svelte.js';

  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();
</script>

<h1>{t('edit_quote')} #{data.id}</h1>
<!-- A refused save comes back with what was typed, not with the stored quote again. -->
<QuoteForm values={form?.values ?? data.values} back={data.back} />
