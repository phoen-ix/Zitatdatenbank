<script lang="ts">
  import { enhance } from '$app/forms';

  import { sending } from '#lib/live.svelte.js';
  import { lang, t } from '#lib/t.svelte.js';
</script>

<h1>{t('admin_import')}</h1>

<section class="card">
  <div class="card-header"><h2>{t('import_title')}</h2></div>
  <form method="post" enctype="multipart/form-data" use:enhance={sending}>
    <div class="field">
      <label for="file">{t('import_file')}</label>
      <input id="file" name="file" type="file" accept=".csv,text/csv" required />
      <p class="help">{t('import_help')}</p>
    </div>
    <div class="field">
      <label for="language">{t('language')}</label>
      <select id="language" name="language">
        <option value="de" selected={lang() === 'de'}>{t('language_de')}</option>
        <option value="en" selected={lang() === 'en'}>{t('language_en')}</option>
      </select>
    </div>
    <div class="field">
      <label for="source">{t('source')}</label>
      <input id="source" name="source" maxlength="100" autocomplete="off" />
    </div>
    <div class="field">
      <label for="default_tags">{t('import_default_tags')}</label>
      <input id="default_tags" name="default_tags" autocomplete="off" />
      <p class="help">{t('tags_help')}</p>
    </div>
    <button class="btn" type="submit">{t('import_button')}</button>
  </form>
</section>

<section class="card">
  <div class="card-header"><h2>{t('export_title')}</h2></div>
  <p>{t('export_help')}</p>
  <a class="btn btn-outline" href="/admin/export.csv" download>{t('export_button')}</a>
</section>
