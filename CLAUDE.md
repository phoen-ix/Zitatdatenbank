# Zitatdatenbank

Bilingual (DE/EN) site for reading, searching and managing ~517k quotes (24.6k German from the datenbörse.net
dump `zitate.sql`, 493k English from the Kaggle `quotes.csv`; 70.7k authors, 146.8k tags after cleanup).
Three containers: `db` (MariaDB 12.3) ← `api` (FastAPI, Python 3.15, SQLAlchemy 2.1, Alembic; no published
port) ← `web` (SvelteKit 3, Svelte 5, TypeScript, adapter-node; the only published port). README.md (German
first, then English) is the user doc.

**Rewritten in November 2026** from a Flask app (a fresh start: no legacy data, URLs or API shapes to keep), in
six milestone commits `Rewrite M1` … `M6`. Each holds its milestone's files in their final state: the history
was tested at its tip, not commit by commit. On `main` since 2026-11-29 (the branch `rewrite` is the same
history). Finished work goes to `main`; no deployment unless asked.

## Commands
```bash
python3 -m venv .venv && .venv/bin/pip install --require-hashes --no-deps --no-cache-dir -r backend/requirements-dev.lock
mise x uv@0.13.10 -- bash scripts/lock.sh . backend   # pyproject.toml (ranges) → hashed requirements*.lock, both projects
scripts/test-db.sh up                              # in-memory MariaDB, 127.0.0.1:25610 (project zitatdatenbank_test)
(cd backend && ../.venv/bin/python -m pytest)      # API tests: MariaDB only, schema rebuilt from the migrations
.venv/bin/python -m pytest tests                   # hygiene scan + hand-kept lists (no database)
.venv/bin/ruff check . && .venv/bin/ruff format --check .
(cd web && npm run typecheck && npm run lint && npm run format:check && npm test && npm run build)   # svelte-check, eslint, prettier, vitest, build
(cd e2e && npm run typecheck && npm run lint && npm run format:check)   # npm run format fixes
scripts/e2e.sh [playwright args]                   # throwaway stack zitatdatenbank_e2e (web 25600, api 25601) + suite
(cd backend && ../.venv/bin/alembic revision --autogenerate -m "…")   # after a model change, against the test db
docker compose exec api python -m cli import-csv|import-quotes|cleanup-quotes|create-admin …
```
Backup round trips need `mariadb-dump`: skipped locally, never with `CI=1`; run them in the api image's test stage
(`docker build --target test -t <test image> backend`, pytest from `backend/requirements-dev.lock`):
`docker run --rm -u 0 --network container:zitatdatenbank_test-db -v "$PWD/backend":/app -w /app -e CI=1 -e
TEST_DATABASE_URL='mysql+pymysql://zitate:test-db-not-a-secret@127.0.0.1:3306/zitatdatenbank?charset=utf8mb4'
--entrypoint python <test image> -m pytest -p no:cacheprovider`.
Local look at the real data: container `zitatdatenbank_dev-db` (127.0.0.1:25611, volume
`zitatdatenbank_dev_db`, throwaway) may hold the full dataset; run `uvicorn app:create_app --factory --port 25612`
in `backend/` (DB_URL, SECRET_KEY) and `node build` in `web/` (API_URL, ORIGIN, PORT=25613,
SESSION_COOKIE_SECURE=false).

## Layout
- `backend/` (flat modules, no package; `uvicorn --factory app:create_app`, one process): `app.py` factory and
  error shape, `settings.py` env, `db.py` engine/sessions/cache/`recount`, `models.py` (+ `Names`), `security.py`
  (scrypt, tokens, limiter), `search.py` (terms, segments, phrase, slug), `routes_public.py`, `routes_admin.py`,
  `backup_service.py`, `import_service.py`, `cleanup_service.py` (CLEANUP_VERSION), `cli.py` (startup and
  operator commands), `migrations/`, `tests/`.
- `web/src/`: `hooks.server.ts` (language, site settings, session, admin guard, theme placeholders, headers),
  `lib/server/api.ts` (the one way to the API), `lib/themes.ts` - THEMES (5 static + 9 animated), COLOR_KEYS (11),
  EFFECT_KEYS (typing_speed, particle_count), `deriveTokens` -, `lib/css/app.css` + `themes.css`, `lib/i18n/`
  (`de.ts` is the source, `en.ts` typed against it), `lib/components/`, `routes/`.
- `e2e/`: own Node package. `tests/` (specs; `usecases/` the hand-overs), `docs/` (screenshot tour, seed,
  fixtures), `COVERAGE.md` (inventory, the acceptance list), `COVERAGE.c.md` (hand-overs).
- `tests/`: `test_test_hygiene.py`, `test_hand_lists.py`. `scripts/`: `e2e.sh`, `docs-screenshots.sh`, `test-db.sh`, `lock.sh`
  (fleet copy).

## Invariants
Backend
- **MariaDB is the only database** (tests too). Its collation `utf8mb4_uca1400_ai_ci` decides identity: `José` =
  `jose` for author and tag names (`models.Names`, keyed by `search.fold`, asks the database on a miss; `ensure`
  resolves a whole batch in one SELECT + one INSERT) and SQL `=` on text ignores case. The db flags
  `--innodb-ft-min-token-size=2 --innodb-ft-enable-stopword=OFF` (docker-compose.yml) are pinned by a test.
- **Search has no ORDER BY** (`routes_public.search_ids`): InnoDB hands full-text rows out by descending score and
  a LIMIT stops early; any ORDER BY fetches every match first (1.6 s instead of 70 ms for "love"). Hits (≤1001
  ids, cached 5 min) are re-ranked in Python: phrase as typed first, then score per length. A 3 s
  `MAX_EXECUTION_TIME` hint ends too-broad searches (422 `search_too_broad`). Known limit: a phrase of only very
  common words ("to be or not to be") may not surface the famous line.
- **Counts are stored** (`author.quote_count`, `tag.quote_count`): after any write that adds, removes or
  re-assigns quotes call `db.recount(session, author_ids, tag_ids)` (commits, drops authors without quotes,
  clears the cache); after other writes `db.invalidate_cache()`. "Without quotes" is asked of the quotes, never
  of the stored count: between a save's commit and its recount a new author counts 0, and another request's
  recount once deleted it (the e2e suite's two workers found that).
- **The cache is this process's, the writes are not** (a CLI import runs in another process): `invalidate_cache()`
  also writes a counter (`setting.data_version`), and `cached()` asks for it at most once a second and empties
  the cache when it changed. So every write path must end in `recount` or `invalidate_cache` (a row changed
  behind their back stays stale for the TTL: 5 min, totals 1 min), and `random_quote` reads min/max ids fresh.
- **Rate limits are for API clients.** The site's own page renders carry `X-Site-Page` and are counted only for
  search (30/min); requests with a valid admin token never. Sign-in: 10 failed/min per address + account, 30
  per address; successful ones never count. Tests that count requests use the `same_minute` fixture.
- **Auth:** `Authorization: Bearer id.session_version.expiry.hmac`; the API reads no cookies and has no
  published port; `web` passes the visitor's address as `X-Client-IP`. Logout and `create-admin` raise
  `session_version` (every session of that admin ends).
- **Every API route outside `PUBLIC`** (`backend/tests/test_routes_refuse_guests.py`) refuses seven kinds of
  non-admin with 401 and unchanged state; the walk descends into FastAPI's included routers.
- **Schema = Alembic** (`backend/migrations`, baseline `0001`); `test_models` fails when models and migrations
  differ. `quote.text_hash` is a generated column (nullable: MariaDB takes no NOT NULL there); `quote.category` is
  the pipeline's scratch (import → cleanup → `tag_categories` makes it a tag, unless it only repeats the author,
  and empties it). `quote.source` is the collection a quote came with, `quote.citation` where it is written.
- **The German source writes `"text" - author, work`** and is stored like that until the cleanup's last text
  step (`split_attribution`, after the author heuristics that read it): text, author, citation. Only the forms
  that cannot be misread are split (22.6k of 24.6k; the rest stay raw), and a second run changes nothing.
- **CSV import:** the API/UI import takes a file as written (`as_is=True`) and reads the export's `language` and
  `source` columns per row (an export imports again as it was); the CLI and the startup import read authors and
  tags as the Kaggle file writes them (work title after the author dropped, "tags" over 100 characters skipped).
- **Backups** hold `author quote tag quote_tags` + `meta.json` (Alembic revision, cleanup version); a restore
  refuses another revision, reads only `dump.sql`/`meta.json` as plain files, and sets `db.restoring` (public API
  answers 503). Backup, restore and CSV import share one job lock (409 `busy`).
- First start on the real dataset: 322–448 s (CSV import ~3–4 min, cleanup ~2–3 min) → 517,541 quotes, 70,678
  authors, 146,779 tags; the api healthcheck has a 30 min `start_period`, and `web` waits for a healthy api.

Web
- **CSP:** scripts by nonce, `style-src 'self'`: no `style=` attribute and no `style:` directive in rendered
  markup (set styles through the element's style object in an action instead). The one exception, SvelteKit's
  route announcer, is allowed by a hash that `vite.config.ts` computes from the installed SvelteKit. No
  `{@html}` anywhere (eslint + `tests/test_hand_lists.py`); schema.org data is written by `hooks.server.ts`.
- **Themes:** the 11 colours are the admin's, served as `--c-*` by `/theme.css?v=<hash>`; text, links, muted text,
  borders, focus and search marks use derived tokens that hold WCAG AA on every surface (`themes.test.ts` for
  all 14 themes, `themes.global.spec.ts` with axe in a browser). Effects are CSS scoped by body class
  `theme-<name>`; endless motion only without `prefers-reduced-motion` and unless paused (cookie `motion`,
  `data-motion` on `<html>`). Never dim text with `opacity` (axe caught it twice).
- **Every UI string** is a key in `lib/i18n/de.ts` and `en.ts`; German is the default; the suite finds elements
  by the German texts. A new accessible name must not contain an existing label as a substring (`Autor`,
  `Tags`, `Löschen`, a theme name …): Playwright matches substrings.
- **Redirect targets from the request** (`?next=`, the Referer) only via `lib/localPath.ts`: browsers read
  `/\x`, `///x` and `/<tab>/x` as host x.
- **The admin guard** is `hooks.server.ts` (every route id under `/admin`: pages, actions, endpoints); the API
  authorises again; `guests.global.spec.ts` walks the routes folder. Mutations are form actions; a flash message
  travels in a cookie (`lib/server/flash.ts`) or in the action's `fail()` data (`flash`). Controls that need
  scripts start `disabled` until hydrated.
- **Admin forms:** `use:enhance={sending}` (`lib/live.svelte.ts`: confirms via `data-confirm`, and empties the
  form after a redirect, which SvelteKit alone does not), and on a page that has a query the action address is
  `action('name')` (`lib/action.ts`): SvelteKit 3 lands a form's answer at the action's address, so a bare
  `?/name` drops `?q=…` when a form is refused. A form action asked without `Accept: text/html` (curl,
  Playwright's `request`) answers 200 with JSON `{type:'redirect',…}` instead of a 303.
- Errors thrown in a `+server.ts` show SvelteKit's bare fallback page (`src/error.html`), not the site's error
  page: endpoints answer with a redirect or JSON instead.
- `ORIGIN` (compose, default `http://localhost:5000`) must be the address visitors use: forms are refused from
  any other origin, and canonical links and the sitemap are built with it. `BEHIND_PROXY=N` is translated to
  adapter-node's `ADDRESS_HEADER`/`XFF_DEPTH` in the web image's command.

Tests
- **No step a person would not take** in a test (sleeps, forced clicks, synthetic events, retries that act,
  waits for network idle, page scripts that click or post): `tests/test_test_hygiene.py` scans every e2e and
  unit file; a kept use goes on its allowlist with count and reason. Use cases (`usecases/*.spec.ts`) reach the
  server only through a browser and import only `./lib`. A failing test is a product finding, not a test to bend.
- **After a click that navigates, assert the destination first** (heading or URL): the old page may still have
  a control of the same name (it did, twice). **A toast stays 6 s:** the same message expected a second time on
  the same page proves nothing; check the state, or close the toast first.
- **The rate limits count by the clock minute:** a test that runs into one allows for a new minute on the way.
  Every browser of a run shares one address and the site takes 30 searches a minute from it: search through
  `searchSite` / `searchAnswered` (support.ts), which wait the "too many requests" page out as a visitor would.
- **Hand-kept lists that copy a registry** (theme lists in the tour and the theme scan, the sweep's pages, the
  fixture count in `uvicorn_seed.py`, doc counts, every test cited in COVERAGE.md) are checked by
  `tests/test_hand_lists.py`.
- **E2E suite** (`e2e/playwright.config.ts`): projects `setup` (imports the fixtures, saves the admin session)
  → `main` (2 workers; every test adds its own quotes with a `uid()` word through `addQuotes`, the admin API on
  127.0.0.1:25601) → `global` (site-wide state: the theme scan; 1 worker) → `limits` (runs into the rate limits,
  last). Every browser of a run shares one address.
- **Stacks:** compose projects `zitatdatenbank_e2e` / `zitatdatenbank_docs` / `zitatdatenbank_test`, never the
  default `zitatdatenbank`; ports 25600+ bound to 127.0.0.1; teardown `down -v --remove-orphans --rmi local`.
  This VM also runs live stacks (`phytotron-*`, `vib-*`, `masonfall_dev-*`, `spdiag_demo-*`): never touch them.
- Demo data = `e2e/docs/fixtures/*.csv` (≤200 rows from the two real sources, raw; `docs/seed.ts` imports and
  cleans them like a first start); `*.csv` is gitignored elsewhere.
- **Docs tour** (`scripts/docs-screenshots.sh`, own stack `zitatdatenbank_docs`; `PORT_BASE=25620` while the e2e
  stack is up): the home page's quotes come from the seeded server (`uvicorn_seed.py`), drawn in request order,
  so the tour's home visits keep their order and `HERO` pins the texts; a new fixture set means a new seed.
  `data/data.tar.gz` (~53 MB, Git LFS) reaches the api container only via the `./data` bind mount.
