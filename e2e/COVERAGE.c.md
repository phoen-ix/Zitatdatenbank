# E2E coverage, part c: use cases (`tests/usecases/`)

`COVERAGE.md` maps every route and feature to a test. This part maps every HAND-OVER: a chain in which
one person gives something to another - a quote, a setting, a theme, a backup, a link - and the next
person uses it.

**Why it exists.** The feature specs put their quotes in through the admin API (`addQuotes`) and read
the admin's work in the admin's own browser, from a stored session. Read from all specs on 2026-11-22:
of 14 hand-overs, 2 were followed to the next person, 10 partly, 2 not; no hand-over test signed the
admin in through the form.

**The rules** (pinned by `tests/test_test_hygiene.py`):

- Every person acts in a browser of their own (`browserOf()`); the admin signs in through the FORM
  (`browserOf(THE_ADMIN)`).
- What is handed over is the SAME thing that is used: the quote, setting, theme or backup the admin made
  in the UI, the file the admin downloaded, the link on a visitor's screen.
- The outcome is read on the affected person's screen.
- A use-case spec calls no API, uses no stored session and imports only `./lib`. Background facts a use
  case is not about (quotes already on the site) come from `given` in `tests/usecases/lib.ts`, the one
  file that posts. Exceptions, by nature: an API client is a program, so `asApiClient` reads what the
  API answers; the operator works on the server, so `operator.putBackup` copies a file into `/backups` and
  `operator.importCsv` runs the command-line import;
  `keptRows` keeps some rows of a downloaded CSV, as someone does in a spreadsheet.

**Found (2026-11-27):** no product bug; all ten chains held. Run again against the rewritten site
(2026-11-29): all ten held. The four chains added for the new features (U11-U14) found one: the export
promised to import again, but the import gave every quote the form's one language, lost its source, cut
an author at a comma and dropped tags over 100 characters (U14; fixed in `import_service.py`, and
`test_an_export_can_be_imported_again` now compares a second export with the first).

- **Run:** `scripts/e2e.sh tests/usecases` (the `setup` and `main` projects run first, as dependencies).
- **Items:** 20 hand-overs - 16 followed here (U1-U16), 4 by `auth.spec.ts` (below).

## Quotes, saved quotes, tags, files - `quotes.spec.ts` (project `main`)

| #   | Hand-over                                                                                                  | Followed to                                                                                                             | Test                                                                                       | Before  | Found   |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------- | ------- |
| U1  | Admin adds a quote in the form                                                                             | a visitor finds it with the navbar search and opens it (text, author, citation, tags); an API client gets it by number  | `U1 a quote the admin adds in the form is found by a visitor and served to an API client`  | partial | nothing |
| U2  | Admin edits a quote                                                                                        | the visitor who has it open reloads: new text, author and tags; the new author's list holds it; the API serves the edit | `U2 an edit reaches the visitor who has the quote open, and the API`                       | partial | nothing |
| U3  | Admin deletes a quote                                                                                      | the visitor who has it open reloads: 404 with "Zitat nicht gefunden."; the API answers 404 `not_found`                  | `U3 a quote the admin deletes is gone for the visitor who has it open, and for the API`    | partial | nothing |
| U4  | Admin deletes a tag                                                                                        | the visitor's page of that tag is a 404 on reload; the quote keeps only its other tag, on the page and in the API       | `U4 a tag the admin deletes leaves the visitor's tag page and the quote`                   | partial | nothing |
| U5  | A visitor copies the address of a tag's list, oldest first, on its second page ("Weiter"), then of a quote | another visitor opening each link sees the same quotes in the same order, the same sort, the same quote                 | `U5 a link one visitor copies shows another visitor the same list page and the same quote` | none    | nothing |

| U11 | A visitor saves a quote; the admin edits it, then deletes it | the visitor's saved list on reload: the edited text; then "Noch nichts gemerkt." | `U11 a quote a visitor saved shows the admin's edit on the saved list, and leaves it once the admin deletes the quote` | new | nothing |
| U12 | Admin renames a tag, then merges it into another | the visitor's open tag page on reload: the new name at its new address; after the merge a 404, the quote carries the other tag, whose page lists both quotes; the API serves it | `U12 a tag the admin renames, then merges into another, is what the visitor finds on the tag's page and on the quote` | new | nothing |
| U13 | Admin imports a CSV file (language, source) | a visitor finds the quote with the navbar search: text, language, author, tags, source; an API client gets the same | `U13 quotes the admin imports from a CSV file are found by a visitor and served to an API client` | new | nothing |
| U14 | Admin downloads the export, keeps some rows, removes those quotes and imports THAT file | a visitor finds each quote again in its own language, with its source, its author (comma and all) and its tags, whatever the import form said | `U14 the rows the admin keeps of an export bring the quotes back as they were, once removed and imported again` | new | the import ignored the file's language and source, cut the author, dropped long tags |

| U15 | Admin gives the ticked quotes a tag, then removes them together | the visitor's open quote on reload carries the tag, whose page lists both quotes; after the removal the tag's page is empty and both quotes are 404s, for the API too | `U15 a tag the admin gives to ticked quotes is on the visitor's quote and the tag's page; removed together, both quotes are gone for the visitor` | new | nothing |

## Site-wide - `site.global.spec.ts` (project `global`)

| #   | Hand-over                                                                                                         | Followed to                                                                                                                                         | Test                                                                                                                       | Before  | Found   |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------- | ------- |
| U6  | Admin saves the site name and quotes per page, then empties the name                                              | a visitor's page on reload: name in the navbar and title, 5 quotes a page; emptied, the default name, 20 a page                                     | `U6 the site name and quotes per page the admin saves are what a visitor gets; emptied, the name falls back`               | partial | nothing |
| U7  | Admin saves a static theme, an animated one, then the default                                                     | a visitor's page on reload: the dark colours and `theme-color`; the animated class and typing; the default again                                    | `U7 a theme the admin saves is what a visitor sees: a static one, an animated one, and back`                               | partial | nothing |
| U8  | Admin saves a colour, "Zurücksetzen", an effect, "Eigene Farben"                                                  | a visitor's page on reload: the navbar colour, back to the default, 7 stars, the custom colours                                                     | `U8 a colour, an effect and "Eigene Farben" the admin saves are what a visitor sees; "Zurücksetzen" takes the colour back` | partial | nothing |
| U9  | Admin restores an older backup, then a newer one                                                                  | the visitor's open quote from after the older backup is a 404, the totals drop by one, the API answers 404; the newer restore brings all of it back | `backup › U9 a restore takes the site back for every visitor; restoring the newer backup brings it forward again`          | partial | nothing |
| U10 | Admin downloads a backup; the server copy is deleted; the operator puts the downloaded file back into `./backups` | the admin restores THAT file; the visitor's quote from after it is a 404                                                                            | `backup › U10 a backup the admin downloaded, put back by the operator once the server copy is gone, restores`              | partial | nothing |

| U16 | The operator imports a CSV on the server's command line while the site runs | a visitor's home page counts the new quotes and tag within a second; the search finds them, and their author's page | `U16 quotes the operator imports on the command line are counted on a visitor's home page within a second, and found` | none | the site counted them only after a minute, and listed their tags after five (found by the docs tour; fixed: `db.py`) |

## Followed elsewhere

| Hand-over                                                                                                        | Test                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The operator's `ADMIN_PASSWORD` → the admin signs in at the form                                                 | `auth.setup › seed the demo quotes and sign the admin in`, `auth › the admin signs in from the navbar and out again`                                         |
| A link to an admin page while signed out → sign in → that page                                                   | `auth › a guest sent to the login page lands on the page they asked for`                                                                                     |
| `create-admin`: a new admin, a new password → sign in at the form; the old password and its sessions are refused | `auth › a new password from \`create-admin\` ends the sessions signed in with the old one`; `newAdmin()` makes the admin of every signing-out test (phase 2) |
| Signed out in another tab, an admin action → sign in → back on a page, nothing changed                           | `auth › signed out in another tab, "Löschen" asks to sign in first, then the admin is back and nothing is deleted` (phase 2)                                 |
