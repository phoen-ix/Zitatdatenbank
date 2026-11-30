<script lang="ts">
  import { t } from '#lib/t.svelte.js';

  import type { PageProps } from './$types';

  let { form }: PageProps = $props();
</script>

<div class="login card">
  <h1>{t('login_title')}</h1>
  <!-- A plain form post: the page that comes back has the name as typed and an empty password. -->
  <form method="post">
    <div class="field">
      <label for="username">{t('username')}</label>
      <!-- The page exists to be typed into: whoever is sent here starts at the name. -->
      <!-- svelte-ignore a11y_autofocus -->
      <input id="username" name="username" value={form?.username ?? ''} autocomplete="username" required autofocus />
    </div>
    <div class="field">
      <label for="password">{t('password')}</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required />
    </div>
    <button class="btn" type="submit">{t('login_button')}</button>
  </form>
</div>

<style>
  .login {
    max-width: 24rem;
    margin-inline: auto;
  }

  .login h1 {
    font-size: 1.5rem;
  }
</style>
