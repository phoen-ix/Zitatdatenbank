# E2E coverage

Inventory of every user-facing route, feature, form, action and error state, and the test that covers it
(`<spec> › [<describe> ›] <title>` for `e2e/tests/<spec>.spec.ts`; `sweep › guest/admin` = the four sweep tests, `themes.global › <theme>` = one per theme,
`guests.global › <who>` = one per kind of visitor who is not signed in; run with `scripts/e2e.sh`). ❌ rows give one reason: (a) needs hardware or an
external account, (b) irreversible external effect, (c) covered at another layer (test cited), (d) cannot be
driven, (e) time-box overrun, (f) waits for an owner decision (named; the test is a `test.fixme`).
`tests/test_hand_lists.py` checks the counts below, that every cited test exists, and the sweep's page lists
against `web/src/routes`.
Hand-overs from one person to the next (admin → visitor, API client; operator → admin; visitor → visitor)
are part c, `COVERAGE.c.md` (`tests/usecases/`).

Extracted 2026-11-29 from:
- pages: `find web/src/routes -name +page.svelte` (21 pages), endpoints: `find web/src/routes -name +server.ts`
- API routes: `backend/routes_public.py`, `backend/routes_admin.py` (walked by `backend/tests/test_routes_refuse_guests.py`)
- messages and error states: the keys in `web/src/lib/i18n/de.ts`, `error(` and `fail(` in `web/src`

**173 items (51 route × role cells, 122 features, forms, actions and error states): 153 ✅, 20 ❌ (c).** Roles: guest (not signed in) and admin (the only account type).
Languages: German (default) and English.

## Routes × roles (breadth: `sweep.spec.ts`)

Every page as guest and admin, in German and English: own heading or landmark, no page error, no console
error (CSP), no 5xx, no failed CSS/JS/font/icon request. Every API route outside its public list refuses a
guest, a removed account, a signed-out, forged or expired token, changing nothing, and lets the admin through:
`backend/tests/test_routes_refuse_guests.py` walks the app's routes in-process (cited as *walk*);
`guests.global.spec.ts` walks the site in front of it the same way: every page, form action and endpoint found in
`web/src/routes/admin`, as a guest, with a made-up session, a signed-out one and a changed token (`<who>`).

| Route | Methods | Guest | Admin |
|---|---|---|---|
| `/` | GET | ✅ sweep › guest (de/en) | ✅ sweep › admin (de/en) |
| `/browse` (+ `language`, `sort`, `after`, `before`) | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/authors` (+ `letter`, `page`) | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/authors/<id>-<name>` | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/tags` (+ `page`) | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/tags/<id>-<name>` | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/search` (empty, `q`, + `language`, `author`, `tag`, `page`) | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/quote/<id>` (known, unknown) | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/favourites` | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/credits` | GET | ✅ sweep › guest | ✅ sweep › admin |
| `/login` | GET | ✅ sweep › guest | ✅ sweep › admin (on to the dashboard) |
| `/login` | POST | ✅ limits › ten failed sign-ins for one account end on a page that says so; the admin still gets in | — (signed in: redirect, swept) |
| `/logout` | POST (GET: 405) | ✅ sweep › guest (405 on GET) | ✅ sweep › admin |
| `/set-lang/<lang>` | GET | ✅ public › the language switch keeps the page and lasts | ✅ sweep › admin (en) |
| `/admin` | GET | ✅ guests.global › <who> is sent to the login page by every page, form action and endpoint under /admin, and changes nothing | ✅ sweep › admin |
| `/admin/quotes` (+ `q`, `author`, `tag`, `page`, `after`, `before`), `/admin/quotes/add`, `/admin/quotes/<id>/edit` | GET | ✅ guests.global › <who> is sent to the login page by every page, form action and endpoint under /admin, and changes nothing | ✅ sweep › admin |
| `/admin/tags` (+ `q`, `page`), `/admin/tags/<id>` | GET | ✅ guests.global › <who> is sent to the login page by every page, form action and endpoint under /admin, and changes nothing | ✅ sweep › admin |
| `/admin/settings`, `/admin/settings/themes` | GET | ✅ guests.global › <who> is sent to the login page by every page, form action and endpoint under /admin, and changes nothing | ✅ sweep › admin |
| `/admin/backup`, `/admin/import` | GET | ✅ guests.global › <who> is sent to the login page by every page, form action and endpoint under /admin, and changes nothing | ✅ sweep › admin |
| The 15 form actions under `/admin` | POST | ✅ guests.global › <who> is sent to the login page by every page, form action and endpoint under /admin, and changes nothing | ✅ guests.global › the same forms, sent by the admin, do change the site (each form: its row below) |
| `/admin/backup/<file>/download`, `/admin/export.csv` | GET | ✅ guests.global › <who> is sent to the login page by every page, form action and endpoint under /admin, and changes nothing | ✅ global › backup › create a backup, download it, restore it (later changes are gone), delete it, admin › import and export › an uploaded CSV becomes quotes with the language, source and tags chosen; the export holds them |
| `/theme.css` | GET | ✅ every test (failed subresources fail the test, `support.ts`) | ✅ |
| `/robots.txt`, `/sitemap.xml`, `/sitemaps/<file>.xml` | GET | ✅ public › the site, the robots file and the sitemap name the same pages | — (same for everyone) |
| `/api/v1/quotes/random` | GET | ✅ api › GET /api/v1/quotes/random returns one quote, with rate-limit headers and no CSP | — |
| `/api/v1/quotes` | GET | ✅ api › GET /api/v1/quotes filters by author, tag and language, pages by cursor, and caps the page size | — |
| `/api/v1/quotes/<id>`, `/api/v1/openapi.json`; `/api/v1/admin/…` and `/api/v1/auth/…` are not served | GET | ✅ api › GET /api/v1/quotes/<id> returns the quote; unknown ids and routes are JSON 404s; the admin API is not here | — |
| `/api/v1/search`, `/api/v1/suggest` | GET | ✅ api › GET /api/v1/search finds by the words of a text, marks them, and names matching authors and tags | — |
| `/health` | GET | ✅ api › GET /health reports the database | — |
| `/_app/…` (scripts, styles) | GET | ✅ every test (failed subresources fail the test, `support.ts`) | ✅ |

## Public pages (depth: `public.spec.ts`, guest, German)

| Feature | Test |
|---|---|
| Home: random quote card, its detail, author and tag links | ✅ public › home › the random quote card links to its detail page, author and tags |
| Home: "Neues Zitat" asks the server again, `Cache-Control: no-store` | ✅ public › home › "Neues Zitat" loads the page again, never from the cache |
| Home: quote of the day, in the page's language, the same on every load | ✅ public › home › the quote of the day stays while the random quote changes |
| Home: totals (quotes, authors, tags), up to date after a write | ✅ public › home › the totals count a new quote, author and tag at once |
| Home: empty database ("Keine Zitate gefunden.") | ❌ (c) `backend/tests/test_api.py::test_a_random_quote_is_any_quote_of_the_language`, `::test_everyone_gets_the_same_quote_of_the_day_until_it_is_deleted` (404s the page turns into the message; the e2e database is shared, never empty) |
| Navbar links (current one marked), brand, quick links, footer credits link | ✅ public › home › the navigation, the quick links and the footer reach every section |
| Phone layout: nothing sticks out, every section and the search in reach | ✅ public › home › on a phone every section and the search stay in reach |
| Skip link | ✅ public › home › the first tab stop skips to the content |
| Lists: order menu (newest, oldest) and language menu, auto-submit, each keeps the other | ✅ public › browse › the sort menu orders newest and oldest first; the language menu narrows; both keep each other |
| Author page, tag page, count | ✅ public › browse › an author page and a tag page narrow the list to theirs |
| Address with a wrong or missing name after the number → 301 to the right one; no number → 404 | ✅ public › browse › an address with the wrong name behind the number moves to the right one; without a number it is a 404 |
| List without quotes | ✅ public › browse › a list without quotes says so |
| All quotes: Weiter, Zurück (pages by the last quote seen) | ✅ public › browse › all quotes page with Weiter and Zurück, newest first |
| "Älteste zuerst" pages forward | ✅ public › browse › "Älteste zuerst" pages forward from the oldest quote |
| A narrowed list pages and stays narrowed | ✅ public › browse › a narrowed list pages too, and keeps what it is narrowed to |
| Authors: letter bar, "Alle", count, author → their quotes | ✅ public › authors and tags › the letter bar filters the authors; "Alle" shows them all; an author opens their quotes |
| Authors: numbered pages, letter kept | ✅ public › authors and tags › more than 50 authors under one letter page with numbered links |
| Tags: most used first, counts, pages, tag → its quotes | ✅ public › authors and tags › the tag index counts quotes per tag, pages, and opens a tag |
| Search: words of the text (marked), matching authors and tags offered, hit count | ✅ public › search › the navbar search finds a quote by the words of its text, and offers the authors and tags of that name |
| Search: suggestions while typing (authors, tags), Escape closes | ✅ public › search › typing in the search offers matching authors and tags as links |
| Search within an author or a tag; the narrowing as a chip that lifts it; language menu | ✅ public › search › searching within an author or a tag narrows the hits, and the narrowing can be lifted |
| Search: no hits, empty query | ✅ public › search › no hits and an empty query say so |
| Search: numbered pages, only pages that exist, each hit once | ✅ public › search › more than 20 hits page with numbered links, and only to pages that exist |
| Search: FULLTEXT operators, markup and `%_` in a query are text | ✅ public › search › FULLTEXT operators and markup in a query are plain text |
| Search: best match first, phrase as typed first, at most 1000 hits, too broad → message | ❌ (c) `backend/tests/test_api.py::test_search_ranks_by_how_much_of_a_text_the_words_are`, `::test_search_puts_the_words_as_typed_before_the_same_words_apart`, `::test_only_the_first_hits_of_a_search_can_be_paged_through`, `::test_a_search_that_runs_too_long_is_ended_and_says_so` (needs a collection built for it) |
| Quote: text with `//` line break, author, tags, number, title, more by the author, way back | ✅ public › quote detail › shows text, author, tags, number, more quotes by the author, and a way back |
| Quote without author; markup in a quote stays text | ✅ public › quote detail › a quote without author says "Unbekannt"; markup in a quote stays text |
| Quote: link preview (Open Graph), description, canonical, structured data, `lang` of the quote | ✅ public › quote detail › a link to a quote shows it in a preview: title, description and what it is |
| Unknown or malformed quote number: 404 with a message | ✅ public › quote detail › an unknown quote number is a 404 with a message |
| Credits: both sources, licences, external links in a new tab | ✅ public › credits name both sources and licences, links open in a new tab |
| Unknown page: 404, way home | ✅ public › an unknown page is a 404 with a way home |
| Language switch: stays on the page, lasts, unknown language ignored | ✅ public › the language switch keeps the page and lasts |
| Language switch: foreign Referer not followed | ❌ (c) `web/src/lib/urls.test.ts › a redirect target taken from the request` |
| robots.txt, sitemap index, sitemap files list the pages, quotes, authors and tags | ✅ public › the site, the robots file and the sitemap name the same pages |
| Copy a quote: its lines, its author (or "Unbekannt") and citation; "Kopiert" for a moment | ✅ visitor › copy and share › "Kopieren" puts the quote and its author on the clipboard, and says so for a moment |
| Share (author, text with citation, address) where the device can share; no button where it cannot | ✅ visitor › copy and share › "Teilen" hands the quote, its author and its address to the device, where the device can share |
| Save from a list; the saved page (last saved first, after a reload too); un-save there | ✅ visitor › saved quotes › a quote saved on a list is on "Favoriten", the last saved first, also after a reload; un-saved there, it leaves at once |
| Save from the home page and the detail page | ✅ visitor › saved quotes › the home page and the detail page save too |
| Saved quotes follow from tab to tab, and are this browser's alone | ✅ visitor › saved quotes › saving in one tab shows in the other at once; another visitor has none of it |
| Saved quotes: what the browser's storage may hold (broken, foreign or doubled entries) | ❌ (c) `web/src/lib/urls.test.ts › saved quotes read from storage` |
| Without scripts: read, search, page; the buttons that need scripts are disabled | ✅ visitor › without scripts a visitor still reads, searches and pages; what needs scripts is switched off, not dead |
| Themes: no WCAG A/AA violation (axe; contrast above all) on home, a list, a quote, search results, the authors and the login form, in all 14 | ✅ themes.global › <theme> (one test per theme; the colours themselves: `web/src/lib/themes.test.ts › what a theme is drawn with`) |

## Sign-in (`auth.spec.ts`, `guests.global.spec.ts`)

| Feature | Test |
|---|---|
| Sign in from the navbar, admin links, sign out | ✅ auth › the admin signs in from the navbar and out again |
| Sign-out ends every session of the admin: a copy of the session from before is refused (X2) | ✅ auth › a copy of the session taken before signing out is refused afterwards |
| New password (`create-admin`) ends the sessions signed in with the old one; old password refused, new one signs in (X2) | ✅ auth › a new password from `create-admin` ends the sessions signed in with the old one |
| Wrong password, unknown user (one message; the name stays in the form, the password does not) | ✅ auth › a wrong password or an unknown user is refused with one message |
| Protected page → login → back to that page (`next`) | ✅ auth › a guest sent to the login page lands on the page they asked for |
| Protected page as guest: "Bitte melden Sie sich an.", focus on the username | ✅ auth › a guest who opens an admin page is asked to sign in |
| `next` pointing elsewhere (`https://…`, `javascript:`) is ignored | ❌ (c) `web/src/lib/urls.test.ts › a redirect target taken from the request` |
| Guest posting to an admin action | ✅ auth › a guest cannot change anything by posting to an admin action |
| Everything under `/admin` (pages, their data, form actions sent plainly and by script, downloads) × guest, made-up session, signed-out session, changed token: the login page, nothing changed | ✅ guests.global › <who> is sent to the login page by every page, form action and endpoint under /admin, and changes nothing (the walk reads the routes folder: guests.global › the walk finds every page, form action and endpoint of the admin area, and knows what each form sends) |
| Signed out in another tab, an admin action → sign in → back on the list the form was on (never the action), nothing changed | ✅ auth › signed out in another tab, "Löschen" asks to sign in first, then the admin is back and nothing is deleted |
| A form sent from another site (another `Origin`): 403, nothing saved; the same form from this site is saved | ✅ auth › a form sent from another site is refused and changes nothing; the same form from this site is saved |

## Admin: quotes, tags, import and export (`admin.spec.ts`, German)

| Feature | Test |
|---|---|
| Dashboard: totals, quick actions (6 links), recent quotes → editor, "Verwaltung" link | ✅ admin › the dashboard counts quotes, authors and tags and links to every admin page |
| Add quote (text, author, citation, language, tags incl. repeated/blank ones) → list + public page (the citation after the author) | ✅ admin › quotes › add a quote with author and tags; it shows in the list and on the site |
| Add quote: empty text blocked by the form, blank text refused, other fields kept, nothing saved | ✅ admin › quotes › a quote needs its text: empty is blocked, blank is refused and the form keeps the rest |
| Edit quote (text, author, citation emptied, tags added/removed); blank text refused | ✅ admin › quotes › edit a quote: new text, author and tags; a blank text keeps the old one |
| Refused edit keeps the fields the admin cleared; the next save keeps them cleared | ✅ admin › quotes › fields cleared before a refused edit stay cleared, and the next save keeps them so |
| "Abbrechen" | ✅ admin › quotes › "Abbrechen" leaves a quote as it was |
| Delete quote: one confirmation, dismissed / accepted | ✅ admin › quotes › delete a quote after one confirmation; dismissing it keeps the quote |
| Edit, delete, bulk action, tag add, rename and delete return to the list as the admin left it (search, filter, page), also after a refused form; never off-site | ✅ repeat › admin › two edits in a row, two deletes from one search, two bulk actions on one search, two tags in a row, two tag deletes from one filter, admin › tags › a renamed tag keeps its quotes and its address; a name another tag has is refused; off-site `next` ❌ (c) `web/src/lib/urls.test.ts › a redirect target taken from the request` |
| Admin search: the words of a text, the authors and tags of that name offered (their quotes one click away), numbered pages of 50 | ✅ admin › quotes › the admin search finds the words of a text, offers the authors and tags of that name, and pages 50 at a time |
| All quotes: Weiter and Zurück, 50 a page, count | ✅ admin › quotes › all quotes page 50 at a time with Weiter and Zurück |
| Edit an unknown quote number | ✅ admin › quotes › an unknown quote number sends the editor back to the list |
| Ticked quotes: none ticked refused; a tag for all, a tag off all, remove all (one confirmation, dismissed sends nothing); "all on this page"; the form starts over | ✅ admin › quotes › ticked quotes get a tag, lose it again, and are removed together after one confirmation |
| Ticked quotes: more than 500, an unknown action, a tag that does not exist | ❌ (c) `backend/tests/test_admin_api.py::test_bulk_delete_tag_and_untag` |
| Add tag, duplicate tag (whatever its case), tag filter, count column, delete tag | ✅ admin › tags › add a tag; a duplicate is refused; the filter finds it; delete it |
| Tag name of only spaces refused with a message | ❌ (c) `backend/tests/test_admin_api.py::test_add_a_tag_once` |
| Deleting a tag in use removes it from its quotes | ✅ admin › tags › deleting a tag in use takes it off its quotes |
| Rename a tag: quotes and count kept, the old address moves to the new name's; a name another tag has is refused | ✅ admin › tags › a renamed tag keeps its quotes and its address; a name another tag has is refused |
| Merge a tag into another (named, whatever its case): one confirmation, quotes moved, none doubled; an unknown tag and the tag itself refused | ✅ admin › tags › merging a tag into another moves its quotes there and removes it, after a confirmation |
| Over-long tag name, tag and author (form maxlength, server cut) | ✅ admin › tags › over-long tag names and authors are cut to their column size, not a server error |
| Admin tag list pages | ✅ admin › tags › the tag list pages 50 at a time |
| CSV import (language, source, tags for all, `//` line breaks) and export (file name, header with language, source and citation, every field) | ✅ admin › import and export › an uploaded CSV becomes quotes with the language, source and tags chosen; the export holds them |
| Import without a file (form), with a file that is no CSV | ✅ admin › import and export › a file that is no CSV, or none at all, is refused with a message |
| Import: a broken file is refused whole; an export imports again as it was (each quote's language and source, an author's comma, long tags); while a backup runs it waits its turn | ❌ (c) `backend/tests/test_admin_api.py::test_a_broken_upload_is_refused_whole`, `::test_an_export_can_be_imported_again`, `::test_a_second_backup_restore_or_import_waits_its_turn` |
| Toasts: close button, auto-hide after 6 s | ✅ admin › a toast closes with its button and on its own after six seconds |

## Site-wide settings, themes, backups (`global.spec.ts`, runs alone after `main`)

| Feature | Test |
|---|---|
| Site name (navbar, `<title>`, empty → default), quotes per page (browse, search) | ✅ global › site name and quotes per page apply to every visitor; an empty name falls back |
| Quotes per page out of range | ✅ global › quotes per page outside 5-100 is blocked by the form (form); server clamp (500 → 100, 1 → 5) ❌ (c) `backend/tests/test_admin_api.py::test_the_site_name_and_page_size_reach_the_site` |
| Settings tabs "Allgemein"/"Themen" (two pages) | ✅ global › the settings tabs switch between "Allgemein" and "Themen" |
| Static theme via the card preview; the form previews it; dark theme colours (body, quotes, `theme-color`) | ✅ global › a static theme recolours the site; a dark one keeps text readable |
| Animated theme: body class, typing animation, typing speed, particle count | ✅ global › an animated theme adds its effects, which can be tuned |
| Colour override of the current theme (picker ↔ hex field, invalid hex ignored), "Zurücksetzen" | ✅ global › customising the current theme overrides a colour; "Zurücksetzen" restores it |
| "Zurücksetzen" while another card is only selected resets the saved theme (D6) | ✅ global › "Zurücksetzen" resets the saved theme, also while another card is only selected |
| Invalid colour or effect values posted directly | ❌ (c) `backend/tests/test_admin_api.py::test_a_theme_takes_only_hex_colours_and_small_whole_numbers` |
| Switching to another theme forgets the overrides of the one before, at once | ✅ global › switching to another theme forgets the colours saved for the one before |
| "Eigene Farben" (custom theme), kept while another theme is the site's | ✅ global › "Eigene Farben" builds a theme from the colour fields, and keeps them for the next time |
| Backup: create, log, download (gzip), restore (confirm dismissed/accepted, later quote gone), delete | ✅ global › backup › create a backup, download it, restore it (later changes are gone), delete it |
| Backup fails (unwritable `/backups`: the one answer of the suite that is a 500), restore fails (broken archive, site untouched) | ✅ global › backup › a backup or restore that fails says why |
| Unknown/malformed backup names (download 404 even for a file that is there; not listed); restore or delete of a backup removed in another tab: "Backup nicht gefunden." | ✅ global › backup › unknown or malformed backup names are 404s; a backup already removed in another tab is said to be gone |
| Two backups in the same second: two files | ❌ (c) `backend/tests/test_backup.py::test_two_backups_in_one_second_are_two_files` (two in a row: repeat.global) |
| A restore refuses a backup of another schema or cleanup version before anything changes; settings and admins are not in a backup | ❌ (c) `backend/tests/test_backup.py::test_what_cannot_be_restored_is_refused_before_anything_changes`, `::test_a_backup_brings_the_quotes_back_and_leaves_settings_and_admins_alone` |
| While a restore replaces the tables the public API answers 503 | ❌ (c) `backend/tests/test_admin_api.py::test_the_public_api_answers_503_while_a_restore_replaces_the_tables` (a restore of the e2e data takes a moment too short to visit in) |
| Database down: 503 page with a way home, `/health` 503 | ✅ global › with the database down, pages show the error page and /health reports it |

## Rate limits (`limits.spec.ts`, runs last)

| Feature | Test |
|---|---|
| 10 failed sign-ins/min per address + account → message on the form; the admin still gets in (successful sign-ins never count, 30 failed per address: `backend/tests/test_admin_api.py::test_ten_failed_sign_ins_a_minute_per_visitor_and_account_then_a_429`, `::test_thirty_failed_sign_ins_a_minute_per_visitor_whatever_the_names`) | ✅ limits › ten failed sign-ins for one account end on a page that says so; the admin still gets in |
| Search 30/min → a 429 page that says so, with a way home | ✅ limits › too many searches end on a page that says so |
| API → JSON 429, `X-RateLimit-*`, `Retry-After` | ✅ limits › the API answers 429 with JSON once the limit is used up |
| Reading pages is not limited, only searching (and programs reading the API) | ❌ (c) `backend/tests/test_api.py::test_pages_the_site_renders_are_only_limited_where_they_search` |

## Done twice in a row (`repeat.spec.ts`; site-wide ones `repeat.global.spec.ts`, project `global`)

Each action twice on the same page, by mouse and keyboard only; the second time shows nothing left over.
(The old site's phone menu is gone: on a phone the sections are a row, `public › home › on a phone …`.)

| Action | Test |
|---|---|
| "Neues Zitat" | ✅ repeat › "Neues Zitat" twice: a quote from the server each time |
| Search again from the results page | ✅ repeat › a second search from the results page shows only its own hits |
| Save, un-save, save again | ✅ repeat › save, un-save and save again: the button and the saved list follow each time |
| Sign in and out twice | ✅ repeat › sign in and out twice in the same browser |
| Two quotes through the form | ✅ repeat › admin › two quotes in a row through the form: the second form starts empty |
| Two edits of one quote | ✅ repeat › admin › two edits in a row: the second form shows the first edit |
| "Abbrechen", then the editor again | ✅ repeat › admin › "Abbrechen" twice: the editor shows the stored quote again, not the abandoned typing |
| Two deletes from one search (the list comes back as the admin left it, D2) | ✅ repeat › admin › two deletes from one search |
| Two bulk actions on one search (ticks and tag field empty again) | ✅ repeat › admin › two bulk actions on one search: the ticks are gone after the first, the search kept |
| Two tags in a row | ✅ repeat › admin › two tags in a row: the field is empty again after the first, the filter kept |
| Two tag deletes from one filter | ✅ repeat › admin › two tag deletes from one filter |
| A tag renamed twice | ✅ repeat › admin › a tag renamed twice: the second form shows the first new name |
| Two CSV files in a row | ✅ repeat › admin › two CSV files in a row: the form is empty again, and each file is imported once |
| Colour override, "Zurücksetzen", the same again | ✅ repeat.global › a colour override, "Zurücksetzen", and the same again |
| Two backups, then both deleted | ✅ repeat.global › two backups in a row are two files, each logged; then both are deleted |

## Not in the browser

| Item | |
|---|---|
| Cleanup: the German source's `"text" - author, work` becomes text, author and citation, only where it cannot be misread, once | ❌ (c) `backend/tests/test_cleanup.py::test_the_attribution_comes_out_of_a_text_only_where_it_cannot_be_misread`, `::TestRunFullCleanup::test_takes_the_attribution_out_of_the_text_after_reading_the_author_from_it` (the demo quotes go through it: `docs/seed.ts`) |
| Two saves at the same moment each keep their new author | ❌ (c) `backend/tests/test_models.py::test_a_recount_leaves_the_author_someone_else_has_just_saved` (found by this suite's two workers, 2026-11-29) |
| A write on the command line (an import) reaches the running site within a second | ❌ (c) `backend/tests/test_models.py::test_a_write_in_another_process_ends_this_ones_cache_within_a_second` |
| CLI `import-csv` | ✅ auth.setup › seed the demo quotes and sign the admin in (imports the fixtures through it, `docs/seed.ts`) |
| CLI `create-admin` (new admin, new password) | ✅ sweep › admin (`newAdmin()`, support.ts, makes each signing-out test's admin); ❌ (c) `backend/tests/test_pipeline.py::test_cli_imports_and_creates_or_resets_an_admin` (the new password, the ended sessions) |
| CLI `import-quotes`, `cleanup-quotes`, startup import, `entrypoint.sh` extracting `data/data.tar.gz` | ❌ (c) `backend/tests/test_pipeline.py::test_cli_imports_and_creates_or_resets_an_admin` (import-quotes), `backend/tests/test_cleanup.py::TestRunFullCleanup::test_cli_command`, `backend/tests/test_pipeline.py::test_the_cli_runs_as_the_container_runs_it`, `backend/tests/test_pipeline.py::test_start_builds_an_empty_database_from_both_sources`, `backend/tests/test_pipeline.py::test_entrypoint_extracts_the_data_archive`, `backend/tests/test_pipeline.py::test_entrypoint_stops_on_an_lfs_pointer` (the e2e stack has no `/data` on purpose: the 517k-quote import takes minutes) |
