import { page } from '$app/state';

/** The address of a named form action that keeps the page's own query. SvelteKit lands a form's answer where
 * its action points (minus the name), so a bare `?/name` on a filtered list would bring a refused form back
 * to the unfiltered one. The name comes first: the first `/…` key is the action. */
export const action = (name: string): string => `?/${name}${page.url.search.replace('?', '&')}`;
