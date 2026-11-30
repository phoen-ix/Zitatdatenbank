<script lang="ts">
  import { enhance } from '$app/forms';

  import Pager from '#lib/components/Pager.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import { action } from '#lib/action.js';
  import { live, sending } from '#lib/live.svelte.js';
  import { n, t } from '#lib/t.svelte.js';
  import { excerpt, withQuery } from '#lib/urls.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  let bulk = $state('add_tag');
  let table: HTMLTableElement | undefined = $state();
  function tickAll(event: Event): void {
    const on = (event.currentTarget as HTMLInputElement).checked;
    for (const box of table?.querySelectorAll<HTMLInputElement>('tbody input[name=ids]') ?? []) box.checked = on;
  }
</script>

<div class="title">
  <h1>{t('admin_quotes')}</h1>
  <a class="btn" href="/admin/quotes/add">{t('add_quote')}</a>
</div>

<form class="toolbar" method="get" action="/admin/quotes" role="search">
  <input
    type="search"
    name="q"
    value={data.q}
    placeholder={t('search_placeholder')}
    aria-label={t('search_placeholder')}
  />
  <button class="btn btn-outline" type="submit">{t('search_button')}</button>
  {#if data.list && data.list.total !== null}<span class="count">{n(data.list.total)} {t('quotes_count')}</span>{/if}
  {#if data.found}
    <span class="count">
      {data.found.total > 1000 ? t('results_over', { n: n(1000) }) : t('results_count', { n: n(data.found.total) })}
    </span>
  {/if}
</form>

{#if data.found}
  {#each [{ title: t('matching_authors'), items: data.found.authors, by: 'author' }, { title: t('matching_tags'), items: data.found.tags, by: 'tag' }] as group (group.by)}
    {#if group.items.length}
      <section class="names" aria-label={group.title}>
        <h2 class="eyebrow">{group.title}</h2>
        <ul class="tags">
          {#each group.items as item (item.id)}
            <li>
              <a class="tag" href={withQuery('/admin/quotes', { [group.by]: item.id })}>
                {item.name}<span class="count">{n(item.quote_count)}</span>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/each}
{/if}

<form method="post" use:enhance={sending}>
  <input type="hidden" name="next" value={data.here} />
  <div class="table-scroll">
    <table bind:this={table}>
      <thead>
        <tr>
          <th>
            <input type="checkbox" aria-label={t('select_all')} onchange={tickAll} disabled={!live.on} />
            {t('id')}
          </th>
          <th>{t('quote')}</th>
          <th>{t('author')}</th>
          <th>{t('tags')}</th>
          <th>{t('actions')}</th>
        </tr>
      </thead>
      <tbody>
        {#each data.quotes as quote (quote.id)}
          <tr>
            <td class="number">
              <label>
                <input
                  type="checkbox"
                  name="ids"
                  value={quote.id}
                  aria-label={t('select_quote', { id: quote.id })}
                />{quote.id}
              </label>
            </td>
            <td lang={quote.language}>{excerpt(quote.text, 140)}</td>
            <td>{quote.author?.name ?? ''}</td>
            <td>
              <div class="tags">
                {#each quote.tags as tag (tag.id)}<span class="tag">{tag.name}</span>{/each}
              </div>
            </td>
            <td class="row-actions">
              <a class="btn btn-outline" href={withQuery(`/admin/quotes/${quote.id}/edit`, { next: data.here })}>
                {t('edit')}
              </a>
              <button
                class="btn btn-danger"
                type="submit"
                formaction={action('delete')}
                name="id"
                value={quote.id}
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
  {#if !data.quotes.length}<p class="notice">{t('no_quotes_found')}</p>{/if}

  {#if data.quotes.length}
    <fieldset class="toolbar bulk">
      <legend class="visually-hidden">{t('bulk_action')}</legend>
      <div>
        <label for="bulk">{t('bulk_action')}</label>
        <select id="bulk" name="bulk" bind:value={bulk}>
          <option value="add_tag">{t('bulk_add_tag')}</option>
          <option value="remove_tag">{t('bulk_remove_tag')}</option>
          <option value="delete">{t('bulk_delete')}</option>
        </select>
      </div>
      {#if bulk !== 'delete'}
        <div>
          <label for="bulk-tag">{t('bulk_tag')}</label>
          <input id="bulk-tag" name="tag" maxlength="200" autocomplete="off" />
        </div>
      {/if}
      <button
        class="btn btn-outline"
        type="submit"
        formaction={action('bulk')}
        data-confirm={bulk === 'delete' ? t('confirm_bulk_delete') : undefined}
        disabled={!live.on}
      >
        {t('apply')}
      </button>
    </fieldset>
  {/if}
</form>

{#if data.found}
  <Pagination
    page={data.found.page}
    pages={data.found.pages}
    href={(number: number) => withQuery('/admin/quotes', { q: data.q, page: number > 1 ? number : null })}
  />
{:else}
  <Pager prev={data.prev} next={data.next} />
{/if}

<style>
  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin-bottom: 1rem;
  }

  .title h1 {
    margin: 0;
  }

  .toolbar input[type='search'] {
    flex: 1 1 14rem;
  }

  .names {
    margin-bottom: 1rem;
  }

  .number label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 400;
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  input[type='checkbox'] {
    min-height: 0;
    width: 1.1rem;
    height: 1.1rem;
  }

  td .tags {
    margin: 0;
  }

  .row-actions {
    white-space: nowrap;
  }

  .row-actions .btn {
    min-height: 2.2rem;
    padding: 0.2rem 0.7rem;
  }

  .bulk {
    margin: 1rem 0 0;
    padding: 0;
    border: 0;
  }
</style>
