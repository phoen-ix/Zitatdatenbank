<script lang="ts">
  import { t } from '#lib/t.svelte.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<!-- A plain form post: the site's name is in every page's frame, which a full page load redraws. -->
<form class="card" method="post">
  <div class="field">
    <label for="site_name">{t('site_name')}</label>
    <input id="site_name" name="site_name" value={data.siteName} maxlength="100" autocomplete="off" />
  </div>
  <div class="field">
    <label for="quotes_per_page">{t('quotes_per_page')}</label>
    <input id="quotes_per_page" name="quotes_per_page" type="number" min="5" max="100" value={data.perPage} required />
  </div>
  <button class="btn" type="submit">{t('save')}</button>
</form>
