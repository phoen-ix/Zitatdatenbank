<script lang="ts">
  import { enhance } from '$app/forms';

  import { sending } from '#lib/live.svelte.js';
  import { t } from '#lib/t.svelte.js';

  interface Values {
    text: string;
    author: string;
    citation: string;
    language: string;
    tags: string;
  }

  /** The form a quote is added and edited with. `values` is what it starts with: the stored quote, or
   * what was typed when the last save was refused. */
  let { values, back }: { values: Values; back: string } = $props();
</script>

<form method="post" use:enhance={sending} class="card">
  <input type="hidden" name="next" value={back} />
  <div class="field">
    <label for="text">{t('quote_text')}</label>
    <textarea id="text" name="text" required>{values.text}</textarea>
    <p class="help">{t('line_break_help')}</p>
  </div>
  <div class="field">
    <label for="author">{t('author')}</label>
    <input id="author" name="author" value={values.author} maxlength="200" autocomplete="off" />
  </div>
  <div class="field">
    <label for="citation">{t('citation')}</label>
    <input id="citation" name="citation" value={values.citation} maxlength="500" autocomplete="off" />
    <p class="help">{t('citation_help')}</p>
  </div>
  <div class="field">
    <label for="language">{t('language')}</label>
    <select id="language" name="language">
      <option value="de" selected={values.language !== 'en'}>{t('language_de')}</option>
      <option value="en" selected={values.language === 'en'}>{t('language_en')}</option>
    </select>
  </div>
  <div class="field">
    <label for="tags">{t('tags')}</label>
    <input id="tags" name="tags" value={values.tags} autocomplete="off" />
    <p class="help">{t('tags_help')}</p>
  </div>
  <button class="btn" type="submit">{t('save')}</button>
  <a class="btn btn-outline" href={back}>{t('cancel')}</a>
</form>
