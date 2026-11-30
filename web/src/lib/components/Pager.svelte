<script lang="ts">
  import { t } from '#lib/t.svelte.js';

  /** "Zurück" and "Weiter" for a list that pages by the last quote seen (no page numbers exist). */
  let { prev, next }: { prev: string | null; next: string | null } = $props();
</script>

{#if prev || next}
  <nav aria-label={t('page_navigation')}>
    <ul class="pagination">
      <li>
        {#if prev}<a href={prev} rel="prev">« {t('prev')}</a>{:else}<span aria-disabled="true">« {t('prev')}</span>{/if}
      </li>
      <li>
        {#if next}<a href={next} rel="next">{t('next')} »</a>{:else}<span aria-disabled="true">{t('next')} »</span>{/if}
      </li>
    </ul>
  </nav>
{/if}
