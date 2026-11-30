<script lang="ts">
  import { n, t } from '#lib/t.svelte.js';
  import { excerpt } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const totals = $derived(data.site.totals);
</script>

<h1>{t('admin_dashboard')}</h1>

<dl class="stats">
  <div class="stat">
    <dt>{t('total_quotes')}</dt>
    <dd>{n(totals.quotes)}</dd>
  </div>
  <div class="stat">
    <dt>{t('total_authors')}</dt>
    <dd>{n(totals.authors)}</dd>
  </div>
  <div class="stat">
    <dt>{t('total_tags')}</dt>
    <dd>{n(totals.tags)}</dd>
  </div>
</dl>

<section aria-labelledby="quick">
  <h2 id="quick">{t('quick_actions')}</h2>
  <div class="quick-links">
    <a class="btn" href="/admin/quotes/add">{t('add_quote')}</a>
    <a class="btn btn-outline" href="/admin/quotes">{t('admin_quotes')}</a>
    <a class="btn btn-outline" href="/admin/tags">{t('admin_tags')}</a>
    <a class="btn btn-outline" href="/admin/settings">{t('admin_settings')}</a>
    <a class="btn btn-outline" href="/admin/backup">{t('admin_backup')}</a>
    <a class="btn btn-outline" href="/admin/import">{t('admin_import')}</a>
  </div>
</section>

<section aria-labelledby="recent">
  <h2 id="recent">{t('recent_quotes')}</h2>
  {#if data.recent.length}
    <ul class="recent">
      {#each data.recent as quote (quote.id)}
        <li>
          <a href="/admin/quotes/{quote.id}/edit" lang={quote.language}>{excerpt(quote.text, 110)}</a>
          <span class="muted">— {quote.author?.name ?? t('unknown_author')}</span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="notice">{t('no_quotes_found')}</p>
  {/if}
</section>

<style>
  .recent {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .recent li {
    padding: 0.55rem 0;
    border-bottom: 1px solid var(--c-border);
  }
</style>
