<script lang="ts">
  import { page } from '$app/state';

  import { isKey } from '#lib/i18n/index.js';
  import { t } from '#lib/t.svelte.js';

  const BY_STATUS = { 404: 'page_not_found', 429: 'rate_limited', 503: 'service_unavailable' } as const;
  const key = $derived(page.error?.key ?? BY_STATUS[page.status as keyof typeof BY_STATUS] ?? 'internal_error');
</script>

<svelte:head><title>{page.status} — {page.data.site?.name ?? 'Zitatdatenbank'}</title></svelte:head>

<div class="error-page">
  <h1>{page.status}</h1>
  <p>{isKey(key) ? t(key) : t('internal_error')}</p>
  <a class="btn" href="/">{t('nav_home')}</a>
</div>
