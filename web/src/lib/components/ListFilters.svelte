<script lang="ts">
  import { n, t } from '#lib/t.svelte.js'

  /** Language and order of a list of quotes: a GET form that sends itself when a choice changes
   * (and has a button for a browser without scripts). */
  let {
    language,
    sort,
    total,
  }: { language: string; sort: string; total: number | null } = $props()

  const send = (event: Event) => (event.currentTarget as HTMLSelectElement).form?.requestSubmit()
</script>

<form class="toolbar" method="get">
  <div>
    <label for="language">{t('language')}</label>
    <select id="language" name="language" onchange={send}>
      <option value="" selected={!language}>{t('language_all')}</option>
      <option value="de" selected={language === 'de'}>{t('language_de')}</option>
      <option value="en" selected={language === 'en'}>{t('language_en')}</option>
    </select>
  </div>
  <div>
    <label for="sort">{t('sort_by')}</label>
    <select id="sort" name="sort" onchange={send}>
      <option value="newest" selected={sort !== 'oldest'}>{t('sort_newest')}</option>
      <option value="oldest" selected={sort === 'oldest'}>{t('sort_oldest')}</option>
    </select>
  </div>
  <noscript><button class="btn btn-outline" type="submit">{t('go')}</button></noscript>
  {#if total !== null}<span class="count">{n(total)} {t('quotes_count')}</span>{/if}
</form>
