# Screenshot gallery

Every screen of Zitatdatenbank, taken by the docs tour (`e2e/docs/tour.spec.ts`) against a
throwaway stack with ~100 sample quotes (`e2e/docs/fixtures/`). The UI is English except for the
first image. The language link in the navigation bar (`EN` / `DE`) switches the language; a browser
set to German gets German from the start.
Regenerate them all with `scripts/docs-screenshots.sh` (see the README, "Screenshots").

## Home (German)

The start page in the default language: the quote of the day, a random quote with **Neues Zitat**
for another one, the totals, shortcuts and the most used tags. Every quote can be copied, shared
(where the device can share) and saved.

<img src="public-home.de.png" alt="German home page with the quote of the day, a random quote and the totals" width="800">

## Home

The same page in English, in full. The quote of the day is the same for every visitor until
midnight; the random quote changes with every visit.

<img src="public-home.png" alt="English home page: quote of the day, random quote, totals, shortcuts and popular tags" width="800">

## Home on a phone

On a narrow screen the sections become a row to swipe, the search moves below it and the cards
stack.

<img src="public-home.mobile.png" alt="Home page on a 390 px wide phone screen" width="390">

## Browse

All quotes, newest first, 20 per page by default (**Settings → Quotes per Page**), with menus for
the language and the order. **Next** and **Previous** page through them.

<img src="public-browse.png" alt="Browse page: list of quotes with the language and sort menus" width="800">

## A tag

Every tag has its own page and address (`/tags/<number>-<name>`): its quotes, the same menus, and a
search within the tag.

<img src="public-tag.png" alt="The page of the tag humor with its quotes" width="800">

## An author

The same for every author (`/authors/<number>-<name>`).

<img src="public-author.png" alt="The page of Oscar Wilde with his quotes" width="800">

## Authors

Every author with the number of quotes, alphabetically, with a letter bar to jump to an initial.

<img src="public-authors.png" alt="Author list with quote counts and the A-Z letter bar" width="800">

## Tags

Every tag with the number of quotes, most used first (equally used ones alphabetically).

<img src="public-tags.png" alt="Tag list with quote counts" width="800">

## Search

The search finds quotes by the words of their text, best match first, and marks the words. Authors
and tags of that name are offered above the hits.

<img src="public-search.png" alt="Search results for the word life, the hits marked" width="800">

## Search suggestions

While typing, the search field offers the authors and tags that match.

<img src="public-search-suggest.png" alt="The search field offering Oscar Wilde for the letters osc" width="800">

## Search without results

<img src="public-search-empty.png" alt="Search page saying no results were found" width="800">

## Quote detail

One quote with its author, where it is written (if known), its tags and number, plus more quotes
by the same author. Its address shows as a preview when shared.

<img src="public-quote.png" alt="Quote detail page with tags and more quotes by Oscar Wilde" width="800">

## Saved quotes

**Save** keeps a quote on this page. The list lives in the visitor's browser only: no account, and
nothing is sent to the server.

<img src="public-favourites.png" alt="Saved quotes page with two quotes" width="800">

## Credits & License

Where the quotes come from and their licenses (CC BY-SA 3.0 for the German, CC0 for the English
quotes). Linked from the footer.

<img src="public-credits.png" alt="Credits and license page" width="800">

## Page not found

<img src="error-404.png" alt="404 page not found" width="800">

## Login

The admin login (**Login** in the navigation bar). The account comes from `ADMIN_USERNAME` /
`ADMIN_PASSWORD`.

<img src="auth-login.png" alt="Login form with username and password" width="800">

## Admin dashboard

Totals, quick actions and the most recently added quotes.

<img src="admin-dashboard.png" alt="Admin dashboard with totals, quick actions and recent quotes" width="800">

## Manage quotes

All quotes, 50 per page, with search, **Add Quote**, edit and delete. Ticked quotes get a tag,
lose one, or are removed together.

<img src="admin-quotes.png" alt="Admin quote list with search, checkboxes, edit and delete buttons" width="800">

## Edit quote

Text (`//` becomes a line break), author, where it is written, language and comma-separated tags.
Missing tags are created on save.

<img src="admin-quote-edit.png" alt="Edit form for a Mark Twain quote with text, author, citation, language and tags" width="800">

## Manage tags

Add a tag, filter the list, edit or delete a tag (its quotes stay, only the tag is removed).

<img src="admin-tags.png" alt="Admin tag list with quote counts, add, edit and delete" width="800">

## Edit tag

Rename a tag (its quotes and its address stay), or merge it into another tag.

<img src="admin-tag-edit.png" alt="Tag editor with a rename form and a merge form" width="800">

## Settings: General

Site name (shown in the navigation bar and page titles) and quotes per page (5-100).

<img src="admin-settings.png" alt="General settings: site name and quotes per page" width="800">

## Settings: Themes

Choose one of the 14 themes (5 colour schemes, 9 animated) or **Custom Colors** and save. Then the
11 colors and, for animated themes, typing speed and particle count of the active theme can be
changed with the color pickers or as hex values and saved; the page previews the colours while
they are chosen. **Reset to Defaults** drops the active theme's changes.

<img src="admin-settings-themes.png" alt="Theme settings: theme picker and the color fields" width="800">

## Backup

**Create Backup** writes a dump of the quotes, authors and tags to `/backups` (the `./backups`
mount). Each backup can be downloaded, restored or deleted. The log lists every run.

<img src="admin-backup.png" alt="Backup page with one backup and its log entry" width="800">

## Import & Export

Upload a CSV file of quotes (up to 20 MB), or download every quote as CSV. An export can be
imported again as it is.

<img src="admin-import.png" alt="Import form for a CSV file and the export download" width="800">

## Themes

The same quote page in every theme. Animated themes type the quote letter by letter and some add
particles (bubbles, stars, embers); a visitor can pause that motion, and a browser set to reduced
motion never starts it. The screenshots are taken with reduced motion, so they show the finished
text without particles in flight. Text, links and borders keep WCAG AA contrast in every theme.

### Klassisch (default)
<img src="theme-klassisch.png" alt="Quote detail in the Klassisch theme" width="800">

### Modern
<img src="theme-modern.png" alt="Quote detail in the Modern theme" width="800">

### Dunkel
<img src="theme-dunkel.png" alt="Quote detail in the Dunkel theme" width="800">

### Wald
<img src="theme-wald.png" alt="Quote detail in the Wald theme" width="800">

### Ozean
<img src="theme-ozean.png" alt="Quote detail in the Ozean theme" width="800">

### Hacker Terminal (animated)
<img src="theme-hacker.png" alt="Quote detail in the animated Hacker Terminal theme" width="800">

### Schreibmaschine (animated)
<img src="theme-typewriter.png" alt="Quote detail in the animated Schreibmaschine theme" width="800">

### Neon Glow (animated)
<img src="theme-neon.png" alt="Quote detail in the animated Neon Glow theme" width="800">

### Pergament (animated)
<img src="theme-pergament.png" alt="Quote detail in the animated Pergament theme" width="800">

### Vaporwave (animated)
<img src="theme-vaporwave.png" alt="Quote detail in the animated Vaporwave theme" width="800">

### Nordlichter (animated)
<img src="theme-aurora.png" alt="Quote detail in the animated Nordlichter theme" width="800">

### Unterwasser (animated)
<img src="theme-unterwasser.png" alt="Quote detail in the animated Unterwasser theme" width="800">

### Kosmos (animated)
<img src="theme-kosmos.png" alt="Quote detail in the animated Kosmos theme" width="800">

### Feuer (animated)
<img src="theme-feuer.png" alt="Quote detail in the animated Feuer theme" width="800">
