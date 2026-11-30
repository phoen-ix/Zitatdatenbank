import { SESSION, call } from '#lib/server/api.js';

import type { RequestHandler } from './$types';

/** A backup file, passed on from the API as it arrives (they are tens of megabytes). */
export const GET: RequestHandler = async (event) => {
  const response = await call(event, `/api/v1/admin/backups/${encodeURIComponent(event.params.file)}`).catch(
    () => null,
  );
  if (response?.status === 401) event.cookies.delete(SESSION, { path: '/' });
  if (!response?.ok) return new Response('Not found', { status: response?.status === 401 ? 401 : 404 });
  const headers = new Headers({ 'content-type': 'application/gzip', 'cache-control': 'no-store' });
  for (const name of ['content-length', 'content-disposition']) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(response.body, { headers });
};
