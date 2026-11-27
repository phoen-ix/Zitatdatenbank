# E2E coverage, part c: use cases (`tests/usecases/`)

`COVERAGE.md` maps every route and feature to a test. This part maps every HAND-OVER: a chain in which
one person gives something to another - a quote, a setting, a theme, a backup, a link - and the next
person uses it.

**Why it exists.** The feature specs put their quotes in through the form's POST (`addQuotes`) and read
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
  file that posts. Two exceptions, by nature: an API client is a program, so `asApiClient` reads what the
  API answers; the operator works on the server, so `operator.putBackup` copies a file into `/backups`.

**Found (2026-11-27):** no product bug; all ten chains held.

- **Run:** `scripts/e2e.sh tests/usecases` (the `setup` and `main` projects run first, as dependencies).
- **Items:** 14 hand-overs - 10 followed here (U1-U10), 4 by `auth.spec.ts` (below).

## Quotes - `quotes.spec.ts` (project `main`)

| # | Hand-over | Followed to | Test | Before | Found |
|---|---|---|---|---|---|
| U1 | Admin adds a quote in the form | a visitor finds it with the navbar search and opens it (text, author, tags); an API client gets it by number | `U1 a quote the admin adds in the form is found by a visitor and served to an API client` | partial | nothing |
| U2 | Admin edits a quote | the visitor who has it open reloads: new text, author and tags; the new author's list holds it; the API serves the edit | `U2 an edit reaches the visitor who has the quote open, and the API` | partial | nothing |
| U3 | Admin deletes a quote | the visitor who has it open reloads: 404 with a message; the API answers 404 | `U3 a quote the admin deletes is gone for the visitor who has it open, and for the API` | partial | nothing |
| U4 | Admin deletes a tag | the visitor's list for that tag is empty on reload; the quote keeps only its other tag, on the page and in the API | `U4 a tag the admin deletes leaves the visitor's tag list and the quote` | partial | nothing |
| U5 | A visitor copies the address of a filtered, sorted list page, then of a quote | another visitor opening each link sees the same quotes in the same order, the same sort, the same quote | `U5 a link one visitor copies shows another visitor the same list page and the same quote` | none | nothing |

## Site-wide - `site.global.spec.ts` (project `global`)

| # | Hand-over | Followed to | Test | Before | Found |
|---|---|---|---|---|---|
| U6 | Admin saves the site name and quotes per page, then empties the name | a visitor's page on reload: name in the navbar and title, 5 quotes a page; emptied, the default name, 20 a page | `U6 the site name and quotes per page the admin saves are what a visitor gets; emptied, the name falls back` | partial | nothing |
| U7 | Admin saves a static theme, an animated one, then the default | a visitor's page on reload: the dark colours and `theme-color`; the animated class and typing; the default again | `U7 a theme the admin saves is what a visitor sees: a static one, an animated one, and back` | partial | nothing |
| U8 | Admin saves a colour, "Zurücksetzen", an effect, "Eigene Farben" | a visitor's page on reload: the navbar colour, back to the default, 7 stars, the custom colours | `U8 a colour, an effect and "Eigene Farben" the admin saves are what a visitor sees; "Zurücksetzen" takes the colour back` | partial | nothing |
| U9 | Admin restores an older backup, then a newer one | the visitor's open quote from after the older backup is a 404, the totals drop by one, the API answers 404; the newer restore brings all of it back | `backup › U9 a restore takes the site back for every visitor; restoring the newer backup brings it forward again` | partial | nothing |
| U10 | Admin downloads a backup; the server copy is deleted; the operator puts the downloaded file back into `./backups` | the admin restores THAT file; the visitor's quote from after it is a 404 | `backup › U10 a backup the admin downloaded, put back by the operator once the server copy is gone, restores` | partial | nothing |

## Followed elsewhere

| Hand-over | Test |
|---|---|
| The operator's `ADMIN_PASSWORD` → the admin signs in at the form | `auth.setup › seed the demo quotes and sign the admin in`, `auth › the admin signs in from the navbar and out again` |
| A link to an admin page while signed out → sign in → that page | `auth › a guest sent to the login page lands on the page they asked for` |
| `flask create-admin`: a new admin, a new password → sign in at the form; the old password and its sessions are refused | `auth › a new password from \`flask create-admin\` ends the sessions signed in with the old one`; `newAdmin()` makes the admin of every signing-out test (phase 2) |
| Signed out in another tab, an admin action → sign in → back on a page, nothing changed | `auth › signed out in another tab, "Löschen" asks to sign in first, then the admin is back and nothing is deleted` (phase 2) |
