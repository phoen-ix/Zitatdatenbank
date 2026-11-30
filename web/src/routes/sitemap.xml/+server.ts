import { api } from '#lib/server/api.js';

import type { RequestHandler } from './$types';

/** The sitemap index: one file for the fixed pages, then one per block of 50,000 ids of each kind. */
export const GET: RequestHandler = async (event) => {
  const blocks = await api<Record<'quotes' | 'authors' | 'tags', number>>(event, '/api/v1/sitemap');
  const files = ['pages'];
  for (const kind of ['quotes', 'authors', 'tags'] as const) {
    for (let block = 0; block < blocks[kind]; block++) files.push(`${kind}-${block}`);
  }
  const entries = files.map((file) => `<sitemap><loc>${event.url.origin}/sitemaps/${file}.xml</loc></sitemap>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join('')}</sitemapindex>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } },
  );
};
