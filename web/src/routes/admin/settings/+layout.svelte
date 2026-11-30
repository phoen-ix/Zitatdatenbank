<script lang="ts">
  import { page } from '$app/state';

  import { t } from '#lib/t.svelte.js';

  import type { LayoutProps } from './$types';

  let { children }: LayoutProps = $props();
  const themes = $derived(page.url.pathname.startsWith('/admin/settings/themes'));
</script>

<h1>{t('admin_settings')}</h1>
<nav class="tabs" aria-label={t('admin_settings')}>
  <a href="/admin/settings" aria-current={themes ? undefined : 'page'}>{t('settings_general')}</a>
  <a href="/admin/settings/themes" aria-current={themes ? 'page' : undefined}>{t('settings_themes')}</a>
</nav>

{@render children()}

<style>
  .tabs {
    display: flex;
    gap: 0.3rem;
    margin-bottom: 1.4rem;
    border-bottom: 1px solid var(--c-border);
  }

  .tabs a {
    padding: 0.6rem 1rem;
    border-bottom: 3px solid transparent;
    color: var(--text);
    text-decoration: none;
  }

  .tabs a[aria-current='page'] {
    border-bottom-color: var(--accent-text);
    font-weight: 650;
  }
</style>
