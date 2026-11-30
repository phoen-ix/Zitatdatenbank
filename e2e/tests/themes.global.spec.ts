import AxeBuilder from '@axe-core/playwright';

import { addQuotes, expect, searchAnswered, setTheme, test, uid } from './support';

/* Every theme, looked at by a machine: the pages a visitor reads most, checked against WCAG 2 A and
 * AA (axe; colour contrast above all) in each of the 14 themes. The colours themselves are tested in
 * web/tests/themes.test.ts; this is what a browser makes of them, on the real markup.
 * Site-wide (the theme is the site's): project `global`. The default theme is put back at the end. */

// The registry's order (web/src/lib/themes.ts): the 5 colour schemes, then the 9 animated themes.
const THEMES = [
  'klassisch',
  'modern',
  'dunkel',
  'wald',
  'ozean',
  'hacker',
  'typewriter',
  'neon',
  'pergament',
  'vaporwave',
  'aurora',
  'unterwasser',
  'kosmos',
  'feuer',
];

// One after the other (the project has one worker), and a theme that fails does not hide the next.
test.describe.configure({ timeout: 180_000 });

let quote: number;

test.beforeAll(async () => {
  const w = uid();
  [quote] = await addQuotes([
    { text: `Barrierefrei ${w} // zweite Zeile`, author: `Autorin ${w}`, tags: `lesbar-${w}, kontrast-${w}` },
    { text: `Noch ein Zitat ${w}`, author: `Autorin ${w}` },
  ]);
});

test.afterAll(async () => {
  await setTheme('klassisch');
});

for (const theme of THEMES) {
  test(`${theme}: home, a list, a quote, search results and the login form have no accessibility violations`, async ({
    page,
  }) => {
    await setTheme(theme);
    // The finished page: no text still being typed. (What moves is tested where the themes are switched.)
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const animated = THEMES.indexOf(theme) >= 5;
    for (const path of ['/', '/browse', `/quote/${quote}`, '/search?q=barrierefrei', '/authors', '/login']) {
      await page.goto(path);
      if (path.startsWith('/search')) {
        await searchAnswered(page);
        await expect(page.locator('.quote-text mark').first()).toBeVisible(); // the hits, not a page that says "later"
      }
      await expect(page.locator('body')).toHaveClass(animated ? `theme-${theme}` : '');
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const found = violations.map(
        (v) =>
          `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} (${n.failureSummary?.split('\n')[1]?.trim() ?? ''})`).join('; ')}`,
      );
      expect(found, `${theme} ${path}`).toEqual([]);
    }
  });
}
