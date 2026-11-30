<script lang="ts">
  import { untrack } from 'svelte';

  import type { Flash } from '#lib/server/flash.js';
  import { t } from '#lib/t.svelte.js';

  /** The message of the last action: in the page from the server on (it shows without scripts), and
   * taken away again after a while once the page is live. */
  let { flash }: { flash: Flash | null } = $props();

  let shown = $state<Flash | null>(untrack(() => flash));
  $effect(() => {
    shown = flash;
    if (!flash) return;
    const timer = setTimeout(() => (shown = null), 6000);
    return () => clearTimeout(timer);
  });
</script>

<div id="toastContainer" role="status" aria-live="polite">
  {#if shown}
    <div class="toast {shown.type}">
      <span>{t(shown.key)}{shown.detail ? `: ${shown.detail}` : ''}</span>
      <button type="button" aria-label={t('close')} onclick={() => (shown = null)}>×</button>
    </div>
  {/if}
</div>
