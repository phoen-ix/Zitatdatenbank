import type { RequestHandler } from './$types';

const API = (process.env.API_URL ?? 'http://api:8000').replace(/\/$/, '');
const PASSED_ON = [
  'content-type',
  'cache-control',
  'retry-after',
  'x-ratelimit-limit',
  'x-ratelimit-remaining',
  'x-ratelimit-reset',
];

/** The public, read-only API for outside clients and for the page's own scripts (suggestions, saved
 * quotes): GET requests are passed to the API as they are, with the visitor's address and without
 * any credentials. What the admin calls never comes through here. */
export const GET: RequestHandler = async ({ params, url, getClientAddress }) => {
  if (!params.path.startsWith('v1/') || /^v1\/(admin|auth)(\/|$)/.test(params.path)) {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }
  const response = await fetch(`${API}/api/${params.path}${url.search}`, {
    headers: { 'X-Client-IP': getClientAddress() },
  }).catch(() => null);
  if (!response) return Response.json({ error: 'service_unavailable' }, { status: 503 });
  const headers = new Headers();
  for (const name of PASSED_ON) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(response.body, { status: response.status, headers });
};
