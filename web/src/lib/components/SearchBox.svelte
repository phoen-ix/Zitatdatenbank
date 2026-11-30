<script lang="ts">
  import { page } from '$app/state';

  import Icon from '#lib/components/Icon.svelte';
  import type { Named } from '#lib/server/api.js';
  import { n, t } from '#lib/t.svelte.js';
  import { authorUrl, tagUrl } from '#lib/urls.js';

  /* The navbar's search. While someone types, the authors and tags that match are offered as links
   * below it: the field stays a plain search box (Enter searches the quotes). */
  let query = $state(page.url.pathname === '/search' ? (page.url.searchParams.get('q') ?? '') : '');
  let found = $state<{ authors: Named[]; tags: Named[] } | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;

  function suggest(): void {
    clearTimeout(timer);
    const asked = query.trim();
    if (asked.length < 2) {
      found = null;
      return;
    }
    timer = setTimeout(() => void ask(asked), 250);
  }

  async function ask(asked: string): Promise<void> {
    const mine = ++latest;
    const response = await fetch(`/api/v1/suggest?q=${encodeURIComponent(asked)}`).catch(() => null);
    if (mine !== latest || !response?.ok) return; // a newer keystroke asked again, or too many requests
    const body = (await response.json()) as { authors: Named[]; tags: Named[] };
    found = body.authors.length || body.tags.length ? body : null;
  }

  function close(): void {
    clearTimeout(timer);
    latest++;
    found = null;
  }
</script>

<svelte:window onkeydown={(event: KeyboardEvent) => event.key === 'Escape' && close()} />

<div
  class="navbar-search"
  onfocusout={(event) => event.currentTarget.contains(event.relatedTarget as Node | null) || close()}
>
  <form action="/search" role="search" onsubmit={close}>
    <input
      type="search"
      name="q"
      bind:value={query}
      oninput={suggest}
      placeholder={t('search_placeholder')}
      aria-label={t('search_placeholder')}
      autocomplete="off"
    />
    <button type="submit" aria-label={t('search_button')}><Icon name="search" /></button>
  </form>
  {#if found}
    <div class="suggestions" role="group" aria-label={t('suggestions')}>
      {#each [{ title: t('matching_authors'), items: found.authors, url: authorUrl }, { title: t('matching_tags'), items: found.tags, url: tagUrl }] as group (group.title)}
        {#if group.items.length}
          <h2>{group.title}</h2>
          <ul>
            {#each group.items as item (item.id)}
              <li>
                <a href={group.url(item)} onclick={close}>
                  {item.name}<span class="count">{n(item.quote_count)}</span>
                </a>
              </li>
            {/each}
          </ul>
        {/if}
      {/each}
    </div>
  {/if}
</div>
