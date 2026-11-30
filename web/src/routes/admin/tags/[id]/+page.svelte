<script lang="ts">
  import { enhance } from '$app/forms';

  import { action } from '#lib/action.js';
  import { live, sending } from '#lib/live.svelte.js';
  import { n, t } from '#lib/t.svelte.js';
  import { tagUrl } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();
</script>

<h1>{t('edit_tag')}: {data.tag.name}</h1>
<p class="muted"><a href={tagUrl(data.tag)}>{n(data.tag.quote_count)} {t('quotes_count')}</a></p>

<form class="card" method="post" action={action('rename')} use:enhance={sending}>
  <input type="hidden" name="next" value={data.back} />
  <div class="field">
    <label for="name">{t('tag_name')}</label>
    <input id="name" name="name" value={form?.name ?? data.tag.name} maxlength="200" autocomplete="off" required />
  </div>
  <button class="btn" type="submit">{t('rename')}</button>
  <a class="btn btn-outline" href={data.back}>{t('cancel')}</a>
</form>

<form class="card" method="post" action={action('merge')} use:enhance={sending}>
  <input type="hidden" name="next" value={data.back} />
  <div class="field">
    <label for="into">{t('merge_into')}</label>
    <input id="into" name="into" value={form?.into ?? ''} maxlength="200" autocomplete="off" required />
    <p class="help">{t('merge_help')}</p>
  </div>
  <button class="btn btn-danger" type="submit" data-confirm={t('confirm_merge')} disabled={!live.on}>
    {t('merge')}
  </button>
</form>
