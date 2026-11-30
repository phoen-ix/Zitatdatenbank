<script lang="ts">
  import { enhance } from '$app/forms';

  import { formatDateTime } from '#lib/i18n/index.js';
  import { live, sending } from '#lib/live.svelte.js';
  import { lang, t } from '#lib/t.svelte.js';

  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const size = (bytes: number) =>
    new Intl.NumberFormat(lang(), { maximumFractionDigits: 1 }).format(
      bytes >= 1048576 ? bytes / 1048576 : bytes / 1024,
    ) + (bytes >= 1048576 ? ' MB' : ' kB');
</script>

<h1>{t('admin_backup')}</h1>

<form method="post" action="?/create" use:enhance={sending}>
  <button class="btn" type="submit">{t('create_backup')}</button>
</form>

{#if data.backups.length}
  <form method="post" use:enhance={sending}>
    <div class="table-scroll">
      <table>
        <thead>
          <tr><th>{t('filename')}</th><th>{t('size')}</th><th>{t('date')}</th><th>{t('actions')}</th></tr>
        </thead>
        <tbody>
          {#each data.backups as backup (backup.filename)}
            <tr>
              <td><code>{backup.filename}</code></td>
              <td>{size(backup.size)}</td>
              <td>{formatDateTime(lang(), backup.modified)}</td>
              <td class="row-actions">
                <a class="btn btn-outline" href="/admin/backup/{backup.filename}/download" download={backup.filename}>
                  {t('download_backup')}
                </a>
                <button
                  class="btn btn-outline"
                  type="submit"
                  formaction="?/restore"
                  name="file"
                  value={backup.filename}
                  data-confirm={t('confirm_restore')}
                  disabled={!live.on}
                >
                  {t('restore_backup')}
                </button>
                <button
                  class="btn btn-danger"
                  type="submit"
                  formaction="?/delete"
                  name="file"
                  value={backup.filename}
                  data-confirm={t('confirm_delete')}
                  disabled={!live.on}
                >
                  {t('delete_backup')}
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </form>
{:else}
  <p class="notice">{t('no_backups')}</p>
{/if}

<h2>{t('log')}</h2>
<div class="table-scroll">
  <table>
    <thead>
      <tr><th>{t('time')}</th><th>{t('level')}</th><th>{t('message')}</th></tr>
    </thead>
    <tbody>
      {#each data.log as entry, i (i)}
        <tr><td>{formatDateTime(lang(), entry.ran_at)}</td><td>{entry.level}</td><td>{entry.message}</td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  form {
    margin-bottom: 1.2rem;
  }

  h2 {
    margin-top: 2rem;
  }

  .row-actions .btn {
    min-height: 2.2rem;
    padding: 0.2rem 0.7rem;
    margin: 0.1rem 0;
  }
</style>
