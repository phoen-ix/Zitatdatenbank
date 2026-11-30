import { describe, expect, it } from 'vitest';

import { parse } from '#lib/favourites.svelte.js';
import { formatNumber, preferred, translate } from '#lib/i18n/index.js';
import { localPath, sameSiteReferrer } from '#lib/localPath.js';
import { authorUrl, excerpt, idOf, quoteUrl, tagUrl } from '#lib/urls.js';

describe('addresses', () => {
  it('carry the id and the readable tail', () => {
    expect(authorUrl({ id: 12, slug: 'johann-wolfgang-von-goethe' })).toBe('/authors/12-johann-wolfgang-von-goethe');
    expect(tagUrl({ id: 7, slug: '' })).toBe('/tags/7'); // a name without a Latin letter
    expect(quoteUrl(3)).toBe('/quote/3');
  });

  it.each([
    ['12-johann-wolfgang-von-goethe', 12],
    ['12', 12],
    ['12-', 12],
    ['0012-x', 12],
    ['goethe', null],
    ['-12', null],
    ['12abc', null],
    ['', null],
    ['9'.repeat(16), null],
  ])('find the id in %j', (ref, id) => {
    expect(idOf(ref)).toBe(id);
  });

  it('cut a text at a word for titles', () => {
    expect(excerpt('Kurz.', 60)).toBe('Kurz.');
    expect(excerpt('Zeile eins//Zeile zwei', 60)).toBe('Zeile eins Zeile zwei');
    expect(excerpt('The quick brown fox jumps over the lazy dog', 20)).toBe('The quick brown fox…');
    expect(excerpt('Donaudampfschifffahrtsgesellschaft', 10)).toBe('Donaudamp…');
  });
});

describe('a redirect target taken from the request', () => {
  it.each(['/admin/quotes?q=x&page=2', '/', '/quote/5'])('%s is a path on this site', (path) => {
    expect(localPath(path)).toBe(path);
  });

  it.each([
    'https://evil.example/',
    '//evil.example',
    '///evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    'javascript:alert(1)',
    'admin',
    '',
    null,
    undefined,
  ])('%j is refused', (url) => {
    expect(localPath(url)).toBeNull();
  });

  it('takes the Referer only from this site', () => {
    const origin = 'https://zitate.example';
    expect(sameSiteReferrer('https://zitate.example/browse?sort=oldest', origin)).toBe('/browse?sort=oldest');
    expect(sameSiteReferrer('https://evil.example/browse', origin)).toBeNull();
    expect(sameSiteReferrer('http://zitate.example/browse', origin)).toBeNull(); // another scheme is another origin
    expect(sameSiteReferrer('https://zitate.example.evil.example/', origin)).toBeNull();
    expect(sameSiteReferrer('not a url', origin)).toBeNull();
    expect(sameSiteReferrer(null, origin)).toBeNull();
  });
});

describe('the two languages', () => {
  it('fill places and write numbers their way', () => {
    expect(translate('de', 'quotes_by', { name: 'Goethe' })).toBe('Zitate von Goethe');
    expect(translate('en', 'quotes_by', { name: 'Goethe' })).toBe('Quotes by Goethe');
    expect(translate('de', 'results_over', {})).toBe('über {n} Treffer'); // a missing value stays visible
    expect(formatNumber('de', 517610)).toBe('517.610');
    expect(formatNumber('en', 517610)).toBe('517,610');
  });

  it.each([
    ['de-AT,de;q=0.9,en;q=0.8', 'de'],
    ['en-GB,en;q=0.9', 'en'],
    ['fr-FR,fr;q=0.9,en;q=0.5', 'en'],
    ['fr', 'de'],
    ['', 'de'],
    [null, 'de'],
  ])('answer Accept-Language %j in %s', (header, lang) => {
    expect(preferred(header)).toBe(lang);
  });
});

describe('saved quotes read from storage', () => {
  it.each([
    ['[3,1,2]', [3, 1, 2]],
    ['[3,3,1]', [3, 1]],
    ['[1,"2",null,-4,0,1.5,{"id":9}]', [1]],
    ['{"1":true}', []],
    ['not json', []],
    [null, []],
  ])('%j gives %j', (raw, ids) => {
    expect(parse(raw)).toEqual(ids);
  });
});
