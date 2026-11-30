<script lang="ts">
  import { t } from '#lib/t.svelte.js';

  /** Numbered pages: the first, the last, and the ones around the current. */
  let { page, pages, href }: { page: number; pages: number; href: (page: number) => string } = $props();

  const shown = $derived.by(() => {
    const numbers: (number | null)[] = [];
    for (let i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - page) <= 2) numbers.push(i);
      else if (numbers.at(-1) !== null) numbers.push(null);
    }
    return numbers;
  });
</script>

{#if pages > 1}
  <nav aria-label={t('page_navigation')}>
    <ul class="pagination">
      <li>
        {#if page > 1}<a href={href(page - 1)} rel="prev">« {t('prev')}</a>{:else}<span aria-disabled="true">
            « {t('prev')}
          </span>{/if}
      </li>
      {#each shown as number, i (i)}
        <li>
          {#if number === null}<span>…</span>{:else}<a
              href={href(number)}
              aria-current={number === page ? 'page' : undefined}
            >
              {number}
            </a>{/if}
        </li>
      {/each}
      <li>
        {#if page < pages}<a href={href(page + 1)} rel="next">{t('next')} »</a>{:else}<span aria-disabled="true">
            {t('next')} »
          </span>{/if}
      </li>
    </ul>
  </nav>
{/if}
