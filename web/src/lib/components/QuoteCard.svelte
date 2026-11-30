<script lang="ts">
  import QuoteActions from '#lib/components/QuoteActions.svelte';
  import QuoteText from '#lib/components/QuoteText.svelte';
  import type { Quote } from '#lib/server/api.js';
  import { t } from '#lib/t.svelte.js';
  import { authorUrl, tagUrl } from '#lib/urls.js';

  let { quote, featured = false, details = true }: { quote: Quote; featured?: boolean; details?: boolean } = $props();
</script>

<article class="card quote" class:featured>
  <figure>
    <QuoteText {quote} />
    <figcaption>
      —
      {#if quote.author}
        <a class="quote-author" href={authorUrl(quote.author)}>{quote.author.name}</a>
      {:else}
        <span class="quote-author">{t('unknown_author')}</span>
      {/if}{#if quote.citation}, <cite>{quote.citation}</cite>{/if}
    </figcaption>
  </figure>
  {#if quote.tags.length}
    <ul class="tags">
      {#each quote.tags as tag (tag.id)}
        <li><a class="tag" href={tagUrl(tag)}>{tag.name}</a></li>
      {/each}
    </ul>
  {/if}
  <QuoteActions {quote} {details} />
</article>
