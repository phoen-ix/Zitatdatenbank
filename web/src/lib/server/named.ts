import { redirect, type RequestEvent } from '@sveltejs/kit';

import { api, type Named } from '#lib/server/api.js';
import { idOf } from '#lib/urls.js';

/** The author or tag an address like `/authors/12-goethe` names. An address without an id is a 404;
 * one whose readable tail is not (or no longer) the current one moves to the right address for good. */
export async function named(event: RequestEvent, kind: 'authors' | 'tags', ref: string): Promise<Named> {
  const id = idOf(ref);
  const found = id ? await api<Named>(event, `/api/v1/${kind}/${id}`) : await api<Named>(event, `/api/v1/${kind}/0`);
  const canonical = `${found.id}${found.slug ? `-${found.slug}` : ''}`;
  if (ref !== canonical) redirect(301, `/${kind}/${canonical}${event.url.search}`);
  return found;
}
