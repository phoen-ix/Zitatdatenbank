import type { RequestHandler } from './$types';

const API = (process.env.API_URL ?? 'http://api:8000').replace(/\/$/, '');

/** For monitors and the container's health check: this server answers, and so do the API and its database. */
export const GET: RequestHandler = async () => {
  const response = await fetch(`${API}/health`).catch(() => null);
  if (!response) return Response.json({ status: 'error', checks: { api: 'error' } }, { status: 503 });
  return new Response(response.body, { status: response.status, headers: { 'content-type': 'application/json' } });
};
