<script lang="ts">
  import { page } from '$app/state';

  import type { Quote } from '#lib/server/api.js';
  import { typing } from '#lib/typing.js';

  /** The quote's text: `//` is a line break, search hits are marked, and on an animated theme it is typed. */
  let { quote }: { quote: Pick<Quote, 'text' | 'language' | 'segments'> } = $props();

  const effects = $derived(page.data.theme);
  // Typed text and marks do not go together: a mark would show before its word is typed.
  const speed = $derived(quote.segments ? 0 : effects.typing_speed);
</script>

{#snippet lines(text: string)}{#each text.split('//') as line, i (i)}{#if i}<br />{/if}{line}{/each}{/snippet}

{#key quote.text}
  <blockquote
    class="quote-text"
    lang={quote.language}
    use:typing={{ speed, cursor: effects.cursor, pauses: effects.pauses }}
  >
    {#if quote.segments}{#each quote.segments as piece, i (i)}{#if i % 2}<mark>
            {@render lines(piece)}
          </mark>{:else}{@render lines(piece)}{/if}{/each}{:else}{@render lines(quote.text)}{/if}
  </blockquote>
{/key}
