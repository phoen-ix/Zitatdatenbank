import { SESSION, call } from '#lib/server/api.js';

import type { RequestHandler } from './$types';

/** Every quote as CSV, passed on from the API as it arrives. */
export const GET: RequestHandler = async (event) => {
  const response = await call(event, '/api/v1/admin/export.csv').catch(() => null);
  if (response?.status === 401) event.cookies.delete(SESSION, { path: '/' });
  if (!response?.ok) return new Response('Not available', { status: response?.status === 401 ? 401 : 503 });
  const headers = new Headers({ 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store' });
  const disposition = response.headers.get('content-disposition');
  if (disposition) headers.set('content-disposition', disposition);
  return new Response(response.body, { headers });
};
