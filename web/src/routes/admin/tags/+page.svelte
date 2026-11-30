<script lang="ts">
  import { enhance } from '$app/forms';

  import Pagination from '#lib/components/Pagination.svelte';
  import { action } from '#lib/action.js';
  import { live, sending } from '#lib/live.svelte.js';
  import { n, t } from '#lib/t.svelte.js';
  import { withQuery } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();
</script>

<h1>{t('admin_tags')}</h1>

<form class="card add" method="post" action={action('add')} use:enhance={sending}>
  <input type="hidden" name="next" value={data.here} />
  <div class="field">
    <label for="name">{t('tag_name')}</label>
    <input id="name" name="name" value={form?.name ?? ''} maxlength="200" autocomplete="off" required />
  </div>
  <button class="btn" type="submit">{t('add_tag')}</button>
</form>

<form class="toolbar" method="get" action="/admin/tags" role="search">
  <input
    type="search"
    name="q"
    value={data.q}
    placeholder={t('search_tags_placeholder')}
    aria-label={t('search_tags_placeholder')}
  />
  <button class="btn btn-outline" type="submit">{t('search_button')}</button>
  {#if data.q}<a class="btn btn-quiet" href="/admin/tags">{t('clear_filter')}</a>{/if}
  <span class="count">{n(data.tags.total)} {t('tags')}</span>
</form>

<form method="post" use:enhance={sending}>
  <input type="hidden" name="next" value={data.here} />
  <div class="table-scroll">
    <table>
      <thead>
        <tr><th>{t('id')}</th><th>{t('tag_name')}</th><th>{t('quotes')}</th><th>{t('actions')}</th></tr>
      </thead>
      <tbody>
        {#each data.tags.items as tag (tag.id)}
          <tr>
            <td>{tag.id}</td>
            <td>{tag.name}</td>
            <td>{n(tag.quote_count)}</td>
            <td class="row-actions">
              <a class="btn btn-outline" href={withQuery(`/admin/tags/${tag.id}`, { next: data.here })}>{t('edit')}</a>
              <button
                class="btn btn-danger"
                type="submit"
                formaction={action('delete')}
                name="id"
                value={tag.id}
                data-confirm={t('confirm_delete')}
                disabled={!live.on}
              >
                {t('delete')}
              </button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</form>
<Pagination
  page={data.tags.page}
  pages={data.tags.pages}
  href={(number: number) => withQuery('/admin/tags', { q: data.q, page: number })}
/>

<style>
  .add {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.8rem;
  }

  .add .field {
    flex: 1 1 16rem;
    margin: 0;
  }

  .toolbar input[type='search'] {
    flex: 1 1 14rem;
  }

  .row-actions {
    white-space: nowrap;
  }

  .row-actions .btn {
    min-height: 2.2rem;
    padding: 0.2rem 0.7rem;
  }
</style>
