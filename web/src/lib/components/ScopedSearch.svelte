<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { t } from '#lib/t.svelte.js';

  /** Search within one author's or one tag's quotes: the search page, narrowed. */
  let { name, id }: { name: 'author' | 'tag'; id: number } = $props();
</script>

<form class="scoped" action="/search" role="search">
  <input type="hidden" {name} value={id} />
  <label class="visually-hidden" for="scoped-q">{t('search_in_these')}</label>
  <input id="scoped-q" type="text" name="q" placeholder={t('search_in_these')} autocomplete="off" required />
  <button class="btn btn-outline" type="submit" aria-label={t('go')}><Icon name="search" /></button>
</form>

<style>
  .scoped {
    display: flex;
    gap: 0.4rem;
    margin-bottom: 1.2rem;
  }

  .scoped input[type='text'] {
    flex: 1;
    min-width: 0;
  }
</style>
