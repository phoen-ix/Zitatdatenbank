import { error } from '@sveltejs/kit';

import { api } from '#lib/server/api.js';

import type { RequestHandler } from './$types';

const PAGES = ['/', '/browse', '/authors', '/tags', '/credits'];

/** One sitemap file: `pages.xml`, or `quotes-3.xml`, `authors-0.xml`, `tags-1.xml` (a block of ids). */
export const GET: RequestHandler = async (event) => {
  const match = /^(?:(pages)|(quotes|authors|tags)-(\d{1,4}))\.xml$/.exec(event.params.file);
  if (!match) error(404, 'page_not_found', { key: 'page_not_found' });
  let paths = PAGES;
  if (!match[1]) {
    const kind = match[2] as 'quotes' | 'authors' | 'tags';
    const block = await api<(number | [number, string])[]>(event, `/api/v1/sitemap/${kind}/${match[3]}`);
    paths = block.map((entry) =>
      typeof entry === 'number' ? `/quote/${entry}` : `/${kind}/${entry[0]}${entry[1] ? `-${entry[1]}` : ''}`,
    );
  }
  const urls = paths.map((path) => `<url><loc>${event.url.origin}${path}</loc></url>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } },
  );
};
