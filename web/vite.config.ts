import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

/* SvelteKit hides its route announcer with an inline style attribute, the one inline style on the
 * site. `style-src 'self'` would refuse it (and every page would log a CSP error), so exactly that
 * attribute is allowed by its hash, read from the installed SvelteKit: an update cannot leave it stale. */
const root = readFileSync('node_modules/@sveltejs/kit/src/runtime/components/root.svelte', 'utf8');
const announcer = /id="svelte-announcer"[^>]*?style="([^"]+)"/s.exec(root);
if (!announcer) throw new Error('vite.config.ts: the route announcer of this SvelteKit has no inline style any more');
const announcerStyle = `sha256-${createHash('sha256').update(announcer[1]!).digest('base64')}` as const;

export default defineConfig({
  plugins: [
    sveltekit({
      compilerOptions: {
        // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
        runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true),
      },
      adapter: adapter(),
      // No inline script without SvelteKit's nonce, no inline style at all (see above), nothing from elsewhere.
      csp: {
        mode: 'nonce',
        directives: {
          'default-src': ['self'],
          'script-src': ['self'],
          'style-src': ['self'],
          'style-src-attr': ['unsafe-hashes', announcerStyle],
          'img-src': ['self', 'data:'],
          'font-src': ['self'],
          'connect-src': ['self'],
          'form-action': ['self'],
          'base-uri': ['self'],
          'frame-ancestors': ['none'],
          'object-src': ['none'],
        },
      },
    }),
  ],
  test: {
    expect: { requireAssertions: true },
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
