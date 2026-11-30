<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { t } from '#lib/t.svelte.js';
</script>

{#snippet external(href: string, text: string)}
  <p><a {href} target="_blank" rel="noopener noreferrer"><Icon name="external" /> {text}</a></p>
{/snippet}

<h1>{t('credits_title')}</h1>

<section class="card">
  <div class="card-header"><h2>{t('credits_source')} 1: Zitatdatenbank</h2></div>
  <p>{t('credits_source_text')}</p>
  {@render external('https://www.datenbörse.net/item/Zitatdatenbank', 'datenbörse.net/item/Zitatdatenbank')}
  <p class="muted">{t('credits_language_note_de')}</p>
</section>

<section class="card">
  <div class="card-header"><h2>{t('credits_source')} 2: Quotes 500K (Kaggle)</h2></div>
  <p>{t('credits_source2_text')}</p>
  {@render external('https://www.kaggle.com/datasets/manann/quotes-500k', 'kaggle.com/datasets/manann/quotes-500k')}
  <p class="muted">{t('credits_language_note_en')}</p>
</section>

<section class="card">
  <div class="card-header"><h2>{t('credits_license')}</h2></div>
  <h3>Zitatdatenbank</h3>
  <p>{t('credits_license_text')}</p>
  {@render external('https://creativecommons.org/licenses/by-sa/3.0/', 'Creative Commons BY-SA 3.0')}
  <p class="notice"><small>{t('credits_ccbysa_summary')}</small></p>
  <h3>Quotes 500K (Kaggle)</h3>
  <p>{t('credits_cc0_text')}</p>
  {@render external('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0 1.0 Universal (Public Domain)')}
</section>
