<script lang="ts">
  import '#lib/css/app.css';
  import '#lib/css/themes.css';

  import { onMount, untrack } from 'svelte';

  import { page } from '$app/state';

  import Icon from '#lib/components/Icon.svelte';
  import Particles from '#lib/components/Particles.svelte';
  import SearchBox from '#lib/components/SearchBox.svelte';
  import Toaster from '#lib/components/Toaster.svelte';
  import { start } from '#lib/favourites.svelte.js';
  import { live } from '#lib/live.svelte.js';
  import type { Flash } from '#lib/server/flash.js';
  import { t } from '#lib/t.svelte.js';

  import type { LayoutProps } from './$types';

  let { data, children }: LayoutProps = $props();

  onMount(() => {
    live.on = true;
    return start();
  });

  const seo = $derived(page.data.seo);
  const title = $derived(seo ? seo.title : data.site.name);
  const canonical = $derived(data.origin + (seo?.canonical ?? page.url.pathname));
  // The message of a form that came back (page.form) or of the page before (a redirect's flash).
  const flash = $derived((page.form as { flash?: Flash } | null)?.flash ?? data.flash);
  const links = $derived([
    { href: '/', label: t('nav_home') },
    { href: '/browse', label: t('nav_browse') },
    { href: '/authors', label: t('nav_authors') },
    { href: '/tags', label: t('nav_tags') },
    { href: '/favourites', label: t('nav_favourites') },
  ]);
  const here = (href: string) => (href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href));

  let moving = $state(untrack(() => data.motion)); // the visitor's switch from here on
  function toggleMotion(): void {
    moving = !moving;
    document.documentElement.dataset.motion = moving ? 'on' : 'off';
    document.cookie = `motion=${moving ? 'on' : 'off'}; path=/; max-age=31536000; samesite=lax`;
  }
</script>

<svelte:head>
  <title>{title}</title>
  {#if seo?.description}<meta name="description" content={seo.description} />{/if}
  {#if seo?.noindex}<meta name="robots" content="noindex, follow" />{:else}<link
      rel="canonical"
      href={canonical}
    />{/if}
  <meta property="og:site_name" content={data.site.name} />
  <meta property="og:title" content={title} />
  {#if seo?.description}<meta property="og:description" content={seo.description} />{/if}
  <meta property="og:type" content={seo?.type ?? 'website'} />
  <meta property="og:url" content={canonical} />
  <meta property="og:locale" content={data.lang === 'de' ? 'de_DE' : 'en_GB'} />
  <meta name="twitter:card" content="summary" />
</svelte:head>

<a class="skip-link" href="#main">{t('skip_to_content')}</a>

<header class="navbar">
  <div class="navbar-inner">
    <a class="navbar-brand" href="/"><span aria-hidden="true">❝</span>{data.site.name}</a>
    <nav aria-label={t('main_navigation')}>
      <ul>
        {#each links as link (link.href)}
          <li>
            <a class="nav-link" href={link.href} aria-current={here(link.href) ? 'page' : undefined}>{link.label}</a>
          </li>
        {/each}
      </ul>
    </nav>
    <SearchBox />
    <ul class="navbar-end">
      {#if data.admin}
        <li>
          <a class="nav-link" href="/admin" aria-current={here('/admin') ? 'page' : undefined}>{t('nav_admin')}</a>
        </li>
        <li>
          <form method="post" action="/logout"><button class="nav-link" type="submit">{t('nav_logout')}</button></form>
        </li>
      {:else}
        <li>
          <a class="nav-link" href="/login" aria-current={here('/login') ? 'page' : undefined}>{t('nav_login')}</a>
        </li>
      {/if}
      <li>
        <a class="nav-link" href="/set-lang/{data.lang === 'de' ? 'en' : 'de'}" rel="nofollow" data-sveltekit-reload>
          {t('nav_language')}
        </a>
      </li>
    </ul>
  </div>
</header>

<Toaster {flash} />

<main id="main" class="main-content" class:wide={page.url.pathname.startsWith('/admin')}>
  {@render children()}
</main>

<footer class="site-footer">
  <p>
    © {t('footer_text')} · <a href="/credits">{t('credits')}</a>
    {#if data.theme.animated}
      ·
      <button type="button" class="btn btn-quiet" onclick={toggleMotion}>
        <Icon name={moving ? 'pause' : 'play'} />{moving ? t('pause_animations') : t('resume_animations')}
      </button>
    {/if}
  </p>
</footer>

{#if data.theme.particle && data.theme.particle_count > 0 && moving}
  <Particles kind={data.theme.particle} count={data.theme.particle_count} />
{/if}
