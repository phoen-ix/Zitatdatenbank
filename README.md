# Zitatdatenbank

Eine zweisprachige (DE/EN) Website zum Lesen, Suchen und Verwalten von ~517.000 Zitaten (24.600 deutsche + 493.000 englische), selbst gehostet als Docker-Stack: MariaDB, eine API (FastAPI) und die Website (SvelteKit).

<img src="docs/screenshots/public-home.de.png" alt="Startseite: Zitat des Tages, Zufallszitat und Statistik (deutsche Oberfläche)" width="800">

**Status:** aktiv gepflegt. CI prüft jeden Push: API-Tests auf MariaDB, die Website (Typen, Lint, Unit-Tests, Build), `pip-audit`, die Screenshot-Tour (als Render-Check) und die E2E-Suite.

<p>
  <img src="docs/screenshots/public-browse.png" alt="Zitate durchsuchen: Liste mit Sprach- und Sortiermenü" width="400">
  <img src="docs/screenshots/public-search.png" alt="Suchergebnisse mit markierten Treffern" width="400">
  <img src="docs/screenshots/admin-settings-themes.png" alt="Admin-Einstellungen: Theme-Auswahl mit Farb- und Effektanpassung" width="400">
  <img src="docs/screenshots/theme-kosmos.png" alt="Zitatdetail im animierten Theme Kosmos" width="400">
</p>

Alle Seiten und alle 14 Themes: [Screenshot-Galerie](docs/screenshots/README.md) (englische Oberfläche, die Startseite auch auf Deutsch).

**Inhalt:** [Schnellstart](#schnellstart) · [Funktionen](#funktionen) · [Themes](#themes) · [API](#api) · [Performance](#performance) · [Sicherheit](#sicherheit) · [Konfiguration](#konfiguration) · [Betrieb](#betrieb) · [Entwicklung](#entwicklung) · [CLI](#cli-befehle) · [Screenshots](#screenshots) · [Daten & Lizenzen](#daten--lizenzen) · [Lizenz](#lizenz) · **[English](#zitatdatenbank-english)**

---

## Schnellstart

Voraussetzung: [Git LFS](https://git-lfs.com). `data/data.tar.gz` liegt in Git LFS; ohne git-lfs enthält der Klon nur eine kleine Pointer-Datei, und der `api`-Container bricht beim Start mit einem entsprechenden Hinweis ab.

```bash
git lfs install && git lfs pull   # einmalig nach dem Klonen: holt data/data.tar.gz (~53 MB)
cp .env.example .env
# .env bearbeiten: SECRET_KEY, die drei Passwörter und ORIGIN (die Adresse, unter der Besucher die Seite aufrufen)

docker compose up -d
```

Die API läuft als UID 1000 und schreibt in `data/` und `backups/` (beide im Repository). Gehört der Klon einem anderen Benutzer: `sudo chown 1000:1000 data backups`.

- **Aufruf:** `http://localhost:5000` (Port über `WEB_PORT`, nur auf `127.0.0.1`, außer `BIND_ADDRESS` sagt anderes), die Verwaltung unter `/admin`.
- **Drei Container:** `db` (MariaDB) ← `api` ← `web`. Nur `web` veröffentlicht einen Port; die API ist von außen nur über `web` erreichbar (`/api/v1/…`).
- **Erster Start (etwa 5 bis 10 Minuten):** Die API entpackt `data/data.tar.gz`, importiert ~24.600 deutsche Zitate aus `zitate.sql` und ~493.000 englische aus `quotes.csv`, bereinigt sie und legt den Admin aus den Umgebungsvariablen an. Den Fortschritt (Schritte [1/5]–[5/5]) zeigt `docker compose logs -f api`; `web` startet, sobald die API bereit ist.
- **Datenbereinigung** nach dem Import (versioniert, läuft einmal):
  - Wiki-Markup, abgeschnittene und falsch zugeordnete Autoren, nicht-lateinische Schriftzeichen, Duplikate
  - Die deutsche Quelle schreibt jedes Zitat als `"Text" - Autor, Werk`: Daraus werden Text, Autor und Fundstelle („Faust I, Vers 1323“).
  - Themen und Kategorien der Quellen werden zu Tags; Sprache und Quelle sind eigene Felder.
- **`ORIGIN`** muss die Adresse sein, die Besucher verwenden (z. B. `https://zitate.example.org`): Formulare werden nur von dort angenommen, und die Links in Sitemap und Seitenkopf werden damit gebaut.
- **HTTPS:** Das Sitzungs-Cookie ist `Secure`. Über reines HTTP funktioniert die Anmeldung nur unter `http://localhost`; auf einem Server die Seite hinter einen HTTPS-Reverse-Proxy stellen. Nur in einem vertrauenswürdigen Netz ohne HTTPS: `BIND_ADDRESS=0.0.0.0` und `SESSION_COOKIE_SECURE=false` (die Website warnt beim Start).
- **Reverse-Proxy:** `BEHIND_PROXY` auf die Zahl der Proxys davor setzen (meist `1`): Die Adresse des Besuchers ist dann der entsprechende Eintrag von rechts in `X-Forwarded-For`; sonst teilen sich alle Besucher die Rate-Limits der Proxy-Adresse. Kompression und HSTS sind Sache des Proxys.

### Admin-Zugang

- **Zugangsdaten:** `ADMIN_USERNAME` (Standard `admin`) und `ADMIN_PASSWORD`; ohne `SECRET_KEY`, `ADMIN_PASSWORD`, `DB_PASSWORD` oder `DB_ROOT_PASSWORD` in `.env` bricht `docker compose` mit einer Meldung ab.
- **Nur beim ersten Anlegen:** Ein späteres Ändern von `ADMIN_PASSWORD` ändert das Passwort nicht. Dafür `docker compose exec api python -m cli create-admin --username <name> --password <neu>` (beendet alle Sitzungen dieses Admins).

### Von Version 1 (Flask)

Version 2 ist neu geschrieben und beginnt mit einer leeren Datenbank: Ein `mariadb-data/` der alten Version wird nicht übernommen (wegsichern oder entfernen, nicht nach `data/db/` verschieben), alte Backups lassen sich nicht einspielen, und die frühere API (`/api/quotes`, `/api/random`) heißt jetzt `/api/v1/…` mit anderen Antworten.

## Funktionen

### Für Besucher

- **Startseite:** Zitat des Tages (für alle dasselbe, je Sprache), ein Zufallszitat (**Neues Zitat** holt ein anderes), Statistik, die meistgenutzten Tags.
- **Durchsuchen:** alle Zitate, neueste oder älteste zuerst, nach Sprache; **Weiter** und **Zurück** blättern gleich schnell, egal wie tief.
- **Autoren- und Tag-Seiten** mit eigener Adresse (`/authors/<nr>-<name>`, `/tags/<nr>-<name>`), Autorenliste mit A–Z-Leiste, Tag-Liste nach Häufigkeit.
- **Suche** nach den Wörtern eines Zitats: beste Treffer zuerst, die Wörter markiert, passende Autoren und Tags als Vorschlag (auch schon beim Tippen), eingrenzbar auf Sprache, einen Autor oder ein Tag.
- **Zitat:** Text (`//` ist ein Zeilenumbruch), Autor, Fundstelle, Tags, weitere Zitate des Autors; **Kopieren**, **Teilen** (wo das Gerät teilen kann) und **Merken**.
- **Gemerkte Zitate** (`/favourites`) liegen nur im Browser des Besuchers: kein Konto, nichts geht an den Server.
- **Zweisprachig:** Deutsch und Englisch, nach der Sprache des Browsers, umschaltbar mit `DE` / `EN`.
- **Für Suchmaschinen und Vorschauen:** eigene Titel und Beschreibungen, kanonische Adressen, Open Graph (ein geteilter Link zeigt das Zitat), strukturierte Daten, `sitemap.xml`, `robots.txt`.
- **Zugänglich:** Kontraste nach WCAG AA in jedem Theme, Sprunglink, sichtbarer Fokus, Tastaturbedienung; ohne JavaScript bleibt alles lesbar und durchsuchbar. Auf schmalen Bildschirmen wird die Navigation zur Zeile zum Wischen.
- **Credits & Lizenz** (`/credits`): Datenquellen und ihre Lizenzen.
- **JSON-API** zum Lesen, siehe [API](#api).

### Verwaltung

- **Dashboard** mit Statistik und den neuesten Zitaten.
- **Zitate:** anlegen, bearbeiten, löschen, suchen; mehrere auf einmal markieren und ihnen ein Tag geben, eines wegnehmen oder sie entfernen.
- **Tags:** anlegen, umbenennen (Zitate und Adresse bleiben), mit einem anderen zusammenführen, löschen.
- **Import & Export:** CSV-Datei hochladen (bis 20 MB, Spalten `quote, author, category`), alle Zitate als CSV herunterladen; ein Export lässt sich unverändert wieder importieren.
- **Einstellungen → Allgemein:** Seitenname und Zitate pro Seite (5–100).
- **Einstellungen → Themen:** Theme wählen, Farben und Effekte anpassen (die Seite zeigt die Farben schon beim Wählen), **Zurücksetzen** stellt das gespeicherte Theme auf seine Standardwerte zurück.
- **Backup:** Dump der Zitate, Autoren und Tags als `.tar.gz` in `./backups` erstellen, herunterladen, wiederherstellen oder löschen; das Protokoll zeigt die letzten Einträge.
- **Rückfragen** vor dem Löschen, Zusammenführen und Wiederherstellen.

## Themes

14 Themes, dazu „Eigene Farben“ (frei wählbare Farben auf Basis von Klassisch). Pro Theme sind in den Admin-Einstellungen alle 11 Farben und 2 Effektwerte (Tippgeschwindigkeit, Partikelanzahl) einstellbar.

| Farbschemata | Animiert |
|----------|----------|
| Klassisch | Hacker Terminal |
| Modern | Schreibmaschine |
| Dunkel | Neon Glow |
| Wald | Pergament |
| Ozean | Vaporwave |
| | Nordlichter |
| | Unterwasser |
| | Kosmos |
| | Feuer |

- **Lesbar mit jeder Farbe:** Text, Links, Rahmen und Fokus werden aus den gewählten Farben so abgeleitet, dass der Kontrast WCAG AA hält, auch bei eigenen Farben.
- **Tipp-Animation:** Animierte Themes tippen das Zitat, mit eigenem Cursor je Theme und einstellbarer Geschwindigkeit.
- **Partikeleffekte:** Blasen (Unterwasser), Sterne (Kosmos) und Funken (Feuer), Anzahl einstellbar.
- **Bewegung nach Wunsch:** Besucher können die Bewegung anhalten; bei `prefers-reduced-motion` beginnt sie gar nicht, und das Zitat steht sofort da.

## API

Lesend, JSON, unter `/api/v1` (Beschreibung als OpenAPI: `/api/v1/openapi.json`). Fehler haben die Form `{"error": "not_found"}`.

| Endpunkt | Liefert | Limit je Adresse |
|----------|---------|-------|
| `GET /api/v1/quotes` | Zitate, neueste zuerst: `language`, `author`, `tag` (Nummern), `sort=newest\|oldest`, `limit` (≤ 100), blättern mit `after` / `before`; oder genau die Zitate in `ids` | 120/Min. |
| `GET /api/v1/quotes/<id>` | ein Zitat, dazu weitere desselben Autors | 120/Min. |
| `GET /api/v1/quotes/random` | ein zufälliges Zitat (`language`) | 30/Min. |
| `GET /api/v1/quotes/today` | das Zitat des Tages (`language`) | 120/Min. |
| `GET /api/v1/search` | Suche: `q`, dazu `language`, `author`, `tag`, `page`, `limit` | 30/Min. |
| `GET /api/v1/suggest` | Autoren und Tags, die zu `q` passen | 120/Min. |
| `GET /api/v1/authors`, `/authors/<id>`, `/tags`, `/tags/<id>` | Autoren (`letter`, `page`) und Tags mit Zitatanzahl | 120/Min. |
| `GET /api/v1/site` | Seitenname, Seitengröße, Theme, Gesamtzahlen | — |
| `GET /health` | `200 {"status": "ok", "checks": {"database": "ok"}}`, bei Datenbankfehler `503` | — |

Ein Zitat:

```json
{
  "id": 42,
  "text": "Das also war des Pudels Kern!",
  "language": "de",
  "source": "Zitatdatenbank",
  "citation": "Faust I, Vers 1323",
  "author": {"id": 7, "name": "Johann Wolfgang von Goethe", "quote_count": 310, "slug": "johann-wolfgang-von-goethe"},
  "tags": [{"id": 3, "name": "Kern", "quote_count": 1, "slug": "kern"}]
}
```

Eine Liste: `{"items": […], "next": 4711, "prev": null, "total": 517000}` (`next` / `prev` sind die Werte für `after` / `before`). Die Suche liefert `items` (jedes mit `segments`: der Text in Stücken, abwechselnd ohne und mit Treffer), `authors`, `tags`, `total`, `page`, `pages`.

Jede begrenzte Antwort trägt `X-RateLimit-Limit`, `X-RateLimit-Remaining` und `X-RateLimit-Reset`; ist das Limit erreicht, kommt `429` mit `Retry-After`.

## Performance

Gemessen mit dem ganzen Datenbestand (517.000 Zitate, 70.000 Autoren, 147.000 Tags) auf einem kleinen Server:

| Was | Antwortzeit der API |
|-------|-------------|
| Listen (auch tief geblättert), ein Zitat, Zufallszitat, Vorschläge | 10–20 ms |
| Suche, erste Seite | meist 110–450 ms |
| Suche, weitere Seiten derselben Anfrage | ~30 ms |
| Suche nach einem einzelnen sehr häufigen Wort | bis ~1,5 s |

- **Blättern ohne OFFSET:** Listen gehen vom zuletzt gesehenen Zitat weiter, die Anzahl je Autor und Tag ist gespeichert.
- **Suche:** ein FULLTEXT-Index (auch über kurze und häufige Wörter wie „und“, „to“, „be“); die besten Treffer werden einmal bestimmt und fünf Minuten gemerkt. Eine zu breite Anfrage wird nach 3 s mit einer Meldung beendet.
- **Bekannte Grenze:** Eine Wortfolge aus lauter sehr häufigen Wörtern („to be or not to be“) findet die berühmte Zeile nicht zuverlässig.
- **Zwischenspeicher** für Gesamtzahlen, Listen und Suchtreffer; jede Änderung leert ihn, auch eine von der Kommandozeile (innerhalb einer Sekunde).

## Sicherheit

- **CSP:** Skripte nur mit Nonce, Styles nur aus eigenen Dateien, keine Inline-Attribute; dazu `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
- **Formulare** werden nur von der eigenen Adresse (`ORIGIN`) angenommen; das Sitzungs-Cookie ist HttpOnly, `SameSite=Lax` und `Secure`.
- **Sitzungen:** 8 Stunden; Abmelden und ein neues Passwort beenden alle Sitzungen des Admins. Passwörter sind mit scrypt gespeichert.
- **Die API** veröffentlicht keinen Port; ihre Verwaltungs-Routen verlangen bei jedem Aufruf die Sitzung des Admins, und die Website gibt sie nicht nach außen weiter. Alles unter `/admin` schickt Unangemeldete zur Anmeldung.
- **Rate-Limits:** Anmeldung (10 Fehlversuche/Min. je Adresse und Konto, 30 je Adresse), Suche (30/Min.) und die API für Programme (30–120/Min.); das Lesen der Seiten ist nicht begrenzt.
- **Weiterleitungen** nach der Anmeldung und beim Sprachwechsel führen nur auf Seiten dieser Site (`/\x`, `///x` und Ähnliches werden abgewiesen).
- **Eingaben:** Suchanfragen sind Text (keine Operatoren), Farben nur als Hex-Werte, Backup-Dateien nur unter ihren eigenen Namen; ein Backup wird vor dem Einspielen geprüft (nur `dump.sql`, keine Links, passende Version).
- **Während eines Restores** antwortet die öffentliche API mit `503`, statt halbe Daten zu zeigen.

## Konfiguration

Alle Werte stehen in `.env.example`; `docker-compose.yml` reicht sie an die Container weiter.

| Variable | Zweck | Standard |
|----------|-------|----------|
| `SECRET_KEY` | Schlüssel für die Sitzungen | — (Pflicht) |
| `DB_ROOT_PASSWORD` | MariaDB-Root-Passwort | — (Pflicht) |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Datenbank und ihr Benutzer | `zitatdatenbank`, `zitate`, — (Pflicht) |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Admin beim ersten Start | `admin`, — (Pflicht) |
| `WEB_PORT` | Host-Port der Website | `5000` |
| `BIND_ADDRESS` | Host-Adresse, auf der der Port veröffentlicht wird; `0.0.0.0`: von anderen Rechnern direkt erreichbar | `127.0.0.1` |
| `ORIGIN` | Adresse, unter der Besucher die Seite aufrufen | `http://localhost:5000` |
| `SESSION_COOKIE_SECURE` | `false`: Sitzungs-Cookie auch über reines HTTP (nur vertrauenswürdiges Netz) | `true` |
| `BEHIND_PROXY` | Zahl der Reverse-Proxys davor; `0`: die Adresse der Verbindung | `0` |
| `LOG_LEVEL` | Log-Level der API | `INFO` |

Technik: MariaDB 12.3 · Python 3.15, FastAPI, SQLAlchemy 2, Alembic · Node 26, SvelteKit 3, Svelte 5, TypeScript. Keine CSS-, UI- oder Icon-Bibliothek, keine Webfonts.

## Betrieb

- **Backup und Restore:** in der Verwaltung unter **Backup**. Ein Backup enthält Zitate, Autoren und Tags (nicht die Einstellungen und Admins). Ein heruntergeladenes Backup kommt zurück, indem man die Datei unter ihrem Namen (`zitate_backup_….tar.gz`) nach `./backups` kopiert; dann steht sie in der Liste zum Wiederherstellen. Ein Backup passt zur Version der App, die es erstellt hat.
- **Große Importe** laufen über die Kommandozeile (siehe [CLI](#cli-befehle)); die Website zeigt neue Zitate innerhalb einer Sekunde.
- **Datenbank-Verzeichnis:** `data/db/`. Eine Installation der Version 2, die es noch als `mariadb-data/` hat, verschiebt es bei gestopptem Stack: `docker compose down && mv mariadb-data data/db`.
- **MariaDB-Upgrade:** Der `db`-Service setzt `MARIADB_AUTO_UPGRADE=1`, `data/db/` wird beim ersten Start mit einer neueren Major-Version aktualisiert. Vorher einen geprüften Dump anlegen: Ein Major-Upgrade lässt sich nicht zurückrollen.
- **Die Volltextsuche** braucht die Server-Optionen aus `docker-compose.yml` (`--innodb-ft-min-token-size=2 --innodb-ft-enable-stopword=OFF`); mit einer eigenen MariaDB müssen sie dort gesetzt sein, bevor die Tabellen entstehen.

## Entwicklung

```bash
python3 -m venv .venv && .venv/bin/pip install --require-hashes --no-deps --no-cache-dir -r backend/requirements-dev.lock
(cd web && npm ci) && (cd e2e && npm ci && npx playwright install chromium)

scripts/test-db.sh up                                  # MariaDB im Arbeitsspeicher, 127.0.0.1:25610
(cd backend && ../.venv/bin/python -m pytest)          # API-Tests (nur MariaDB; Schema aus den Migrationen)
.venv/bin/python -m pytest tests                       # Wächter: Testhygiene, handgepflegte Listen
.venv/bin/ruff check . && .venv/bin/ruff format --check .
(cd web && npm run typecheck && npm run lint && npm run format:check && npm test && npm run build)
mise x uv@0.13.10 -- bash scripts/lock.sh . backend   # nach einer Änderung an einer pyproject.toml
```

Die Abhängigkeiten stehen als Bereiche in `pyproject.toml` (Wurzel: Wächter, `backend/`: API) und werden nur aus den
gehashten `requirements*.lock` installiert.

Lokal starten, gegen die Test-Datenbank:

```bash
export DB_URL='mysql+pymysql://zitate:test-db-not-a-secret@127.0.0.1:25610/zitatdatenbank?charset=utf8mb4' SECRET_KEY=dev
(cd backend && ../.venv/bin/python -m cli create-admin --username admin --password admin \
  && ../.venv/bin/python -m cli import-csv ../e2e/docs/fixtures/quotes-en.csv --language en --source Kaggle \
  && ../.venv/bin/uvicorn app:create_app --factory --port 8000) &
(cd web && API_URL=http://127.0.0.1:8000 npm run dev)   # http://localhost:5173
```

Aufbau: `backend/` (API, Import, Bereinigung, Backups, Migrationen, Tests), `web/` (Website), `e2e/` (Playwright), `tests/` (Wächter), `scripts/`. Die Regeln und Fallstricke stehen in [`CLAUDE.md`](CLAUDE.md).

### E2E-Tests

Die Playwright-Suite in `e2e/tests/` prüft jede Seite und jede Funktion im Browser gegen einen Wegwerf-Stack aus den Produktions-Images (Compose-Projekt `zitatdatenbank_e2e`, nur `127.0.0.1:25600`). Was womit abgedeckt ist, steht in [`e2e/COVERAGE.md`](e2e/COVERAGE.md); die Übergaben von einer Person zur nächsten (Admin → Besucher, Datei → Import) in [`e2e/COVERAGE.c.md`](e2e/COVERAGE.c.md).

```bash
scripts/e2e.sh                      # ganze Suite, Stack wird danach abgebaut
scripts/e2e.sh --grep backup        # Playwright-Argumente werden durchgereicht
```

## CLI-Befehle

Im Stack mit `docker compose exec api python -m cli …`:

- `import-csv <pfad> --language de|en [--source …] [--default-tags "a,b"]`: Zitate aus einer CSV importieren (Spalten `quote, author, category`; der Ordner `./data` ist im Container `/data`)
- `import-quotes <pfad>`: Zitate aus dem SQL-Dump der deutschen Quelle importieren
- `cleanup-quotes`: die Bereinigung erneut laufen lassen (Markup, Autoren, Fundstellen, Duplikate)
- `create-admin --username X --password Y`: Admin anlegen oder sein Passwort neu setzen (beendet seine Sitzungen)

## Screenshots

Die Bilder erzeugt die Screenshot-Tour (`e2e/docs/`, Playwright):

```bash
scripts/docs-screenshots.sh                  # schreibt docs/screenshots/*.png
PORT_BASE=25620 scripts/docs-screenshots.sh /tmp/shots   # anderer Port / Zielordner
```

- **Stack:** baut die Images und startet einen Wegwerf-Stack (Compose-Projekt `zitatdatenbank_docs`, nur `127.0.0.1`, ohne Bind-Mounts, also ohne `data/data.tar.gz`).
- **Ablauf:** importiert ~100 Beispielzitate aus `e2e/docs/fixtures/` und fotografiert jede Seite und jedes Theme.
- **Auf GitHub** liefert der Workflow **Docs screenshots** (Actions, manuell) dieselben Bilder als Artefakt.

## Daten & Lizenzen

- **Deutsch:** ~24.600 Zitate aus der [Zitatdatenbank von datenbörse.net](https://www.datenbörse.net/item/Zitatdatenbank), Lizenz [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- **Englisch:** ~493.000 Zitate aus [Quotes 500K (Kaggle)](https://www.kaggle.com/datasets/manann/quotes-500k), Lizenz [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- Die Seite **Credits & Lizenz** (`/credits`) nennt beide Quellen samt Lizenz.

## Lizenz

MIT - siehe [LICENSE](LICENSE).

---

# Zitatdatenbank (English)

A bilingual (DE/EN) website for reading, searching and managing ~517,000 quotes (24.6k German + 493k English), self-hosted as a Docker stack: MariaDB, an API (FastAPI) and the site (SvelteKit).

<img src="docs/screenshots/public-home.png" alt="Home page: quote of the day, random quote, statistics and popular tags (English UI)" width="800">

**Status:** actively maintained. CI checks every push: API tests on MariaDB, the site (types, lint, unit tests, build), `pip-audit`, the screenshot tour (as a render check) and the E2E suite.

<p>
  <img src="docs/screenshots/public-browse.png" alt="Browse quotes: list with the language and sort menus" width="400">
  <img src="docs/screenshots/public-search.png" alt="Search results with the hits marked" width="400">
  <img src="docs/screenshots/admin-settings-themes.png" alt="Admin settings: theme picker with color and effect customization" width="400">
  <img src="docs/screenshots/theme-kosmos.png" alt="Quote detail in the animated Kosmos theme" width="400">
</p>

Every page and all 14 themes: [screenshot gallery](docs/screenshots/README.md).

**Contents:** [Quick start](#quick-start) · [Features](#features) · [Themes](#themes-1) · [API](#api-1) · [Performance](#performance-1) · [Security](#security) · [Configuration](#configuration) · [Operation](#operation) · [Development](#development) · [CLI](#cli-commands) · [Screenshots](#screenshots-1) · [Data & Licences](#data--licences) · [License](#license) · **[Deutsch](#zitatdatenbank)**

---

## Quick start

Requires [Git LFS](https://git-lfs.com). `data/data.tar.gz` lives in Git LFS; without git-lfs the clone holds only a small pointer file, and the `api` container stops at start-up with a message saying so.

```bash
git lfs install && git lfs pull   # once after cloning: fetches data/data.tar.gz (~53 MB)
cp .env.example .env
# edit .env: SECRET_KEY, the three passwords and ORIGIN (the address visitors use for the site)

docker compose up -d
```

The API runs as UID 1000 and writes to `data/` and `backups/` (both part of the repository). If the clone belongs to another user: `sudo chown 1000:1000 data backups`.

- **Open:** `http://localhost:5000` (port via `WEB_PORT`, on `127.0.0.1` only unless `BIND_ADDRESS` says otherwise), the admin area at `/admin`.
- **Three containers:** `db` (MariaDB) ← `api` ← `web`. Only `web` publishes a port; the API is reachable from outside only through `web` (`/api/v1/…`).
- **First start (about 5 to 10 minutes):** the API extracts `data/data.tar.gz`, imports ~24,600 German quotes from `zitate.sql` and ~493,000 English ones from `quotes.csv`, cleans them and creates the admin from the environment. `docker compose logs -f api` shows the progress (steps [1/5]–[5/5]); `web` starts once the API is ready.
- **Data cleanup** after the import (versioned, runs once):
  - wiki markup, truncated and misattributed authors, non-Latin scripts, duplicates
  - The German source writes every quote as `"text" - author, work`: that becomes the text, the author and the citation ("Faust I, Vers 1323").
  - The sources' topics and categories become tags; language and source are fields of their own.
- **`ORIGIN`** must be the address visitors use (e.g. `https://quotes.example.org`): forms are only accepted from it, and the links in the sitemap and the page head are built with it.
- **HTTPS:** the session cookie is `Secure`. Over plain HTTP, signing in only works on `http://localhost`; on a server, put the site behind an HTTPS reverse proxy. Only on a trusted network without HTTPS: `BIND_ADDRESS=0.0.0.0` and `SESSION_COOKIE_SECURE=false` (the site warns at start-up).
- **Reverse proxy:** set `BEHIND_PROXY` to the number of proxies in front (usually `1`): the visitor's address is then that entry from the right in `X-Forwarded-For`; otherwise all visitors share the proxy address's rate limits. Compression and HSTS are the proxy's job.

### Admin access

- **Credentials:** `ADMIN_USERNAME` (default `admin`) and `ADMIN_PASSWORD`; without `SECRET_KEY`, `ADMIN_PASSWORD`, `DB_PASSWORD` or `DB_ROOT_PASSWORD` in `.env`, `docker compose` stops with a message.
- **Only on first creation:** changing `ADMIN_PASSWORD` later does not change the password. Use `docker compose exec api python -m cli create-admin --username <name> --password <new>` (ends every session of that admin).

### Coming from version 1 (Flask)

Version 2 is a rewrite and starts with an empty database: a `mariadb-data/` of the old version is not taken over (move it away or remove it, not to `data/db/`), old backups cannot be restored, and the former API (`/api/quotes`, `/api/random`) is now `/api/v1/…` with other answers.

## Features

### For visitors

- **Home:** the quote of the day (the same for everyone, per language), a random quote (**New Quote** fetches another), statistics, the most used tags.
- **Browse:** all quotes, newest or oldest first, by language; **Next** and **Previous** are equally fast however deep.
- **Author and tag pages** with addresses of their own (`/authors/<no>-<name>`, `/tags/<no>-<name>`), an author list with an A–Z bar, a tag list by use.
- **Search** by the words of a quote: best matches first, the words marked, matching authors and tags offered (already while typing), narrowed to a language, an author or a tag.
- **Quote:** text (`//` is a line break), author, citation, tags, more quotes by the author; **Copy**, **Share** (where the device can share) and **Save**.
- **Saved quotes** (`/favourites`) live in the visitor's browser only: no account, nothing goes to the server.
- **Bilingual:** German and English, by the browser's language, switched with `DE` / `EN`.
- **For search engines and link previews:** titles and descriptions per page, canonical addresses, Open Graph (a shared link shows the quote), structured data, `sitemap.xml`, `robots.txt`.
- **Accessible:** WCAG AA contrast in every theme, a skip link, a visible focus, keyboard operation; without JavaScript everything stays readable and searchable. On narrow screens the navigation becomes a row to swipe.
- **Credits & License** (`/credits`): data sources and their licences.
- **JSON API** for reading, see [API](#api-1).

### Admin area

- **Dashboard** with statistics and the newest quotes.
- **Quotes:** add, edit, delete, search; tick several and give them a tag, take one off, or remove them.
- **Tags:** add, rename (quotes and address stay), merge into another, delete.
- **Import & Export:** upload a CSV file (up to 20 MB, columns `quote, author, category`), download every quote as CSV; an export can be imported again as it is.
- **Settings → General:** site name and quotes per page (5–100).
- **Settings → Themes:** choose a theme, adjust colors and effects (the page shows the colors while they are chosen), **Reset to Defaults** puts the saved theme back to its defaults.
- **Backup:** create a dump of the quotes, authors and tags as `.tar.gz` in `./backups`, download, restore or delete it; the log shows the latest entries.
- **Confirmations** before deleting, merging and restoring.

## Themes

14 themes, plus "Custom Colors" (freely chosen colors based on Klassisch). All 11 colors and 2 effect values (typing speed, particle count) can be set per theme in the admin settings.

| Color schemes | Animated |
|--------|----------|
| Klassisch | Hacker Terminal |
| Modern | Schreibmaschine |
| Dunkel | Neon Glow |
| Wald | Pergament |
| Ozean | Vaporwave |
| | Nordlichter |
| | Unterwasser |
| | Kosmos |
| | Feuer |

- **Readable with any color:** text, links, borders and focus are derived from the chosen colors so that contrast holds WCAG AA, with custom colors too.
- **Typing animation:** animated themes type the quote, with a cursor of their own and an adjustable speed.
- **Particle effects:** bubbles (Unterwasser), stars (Kosmos) and embers (Feuer), count adjustable.
- **Motion by choice:** visitors can pause the motion; with `prefers-reduced-motion` it never starts, and the quote is there at once.

## API

Read-only, JSON, under `/api/v1` (described as OpenAPI: `/api/v1/openapi.json`). Errors have the form `{"error": "not_found"}`.

| Endpoint | Returns | Limit per address |
|----------|---------|-------|
| `GET /api/v1/quotes` | quotes, newest first: `language`, `author`, `tag` (numbers), `sort=newest\|oldest`, `limit` (≤ 100), paging with `after` / `before`; or exactly the quotes in `ids` | 120/min |
| `GET /api/v1/quotes/<id>` | one quote, with more by the same author | 120/min |
| `GET /api/v1/quotes/random` | a random quote (`language`) | 30/min |
| `GET /api/v1/quotes/today` | the quote of the day (`language`) | 120/min |
| `GET /api/v1/search` | search: `q`, plus `language`, `author`, `tag`, `page`, `limit` | 30/min |
| `GET /api/v1/suggest` | authors and tags that match `q` | 120/min |
| `GET /api/v1/authors`, `/authors/<id>`, `/tags`, `/tags/<id>` | authors (`letter`, `page`) and tags with their quote counts | 120/min |
| `GET /api/v1/site` | site name, page size, theme, totals | — |
| `GET /health` | `200 {"status": "ok", "checks": {"database": "ok"}}`, `503` on a database error | — |

A quote:

```json
{
  "id": 42,
  "text": "Das also war des Pudels Kern!",
  "language": "de",
  "source": "Zitatdatenbank",
  "citation": "Faust I, Vers 1323",
  "author": {"id": 7, "name": "Johann Wolfgang von Goethe", "quote_count": 310, "slug": "johann-wolfgang-von-goethe"},
  "tags": [{"id": 3, "name": "Kern", "quote_count": 1, "slug": "kern"}]
}
```

A list: `{"items": […], "next": 4711, "prev": null, "total": 517000}` (`next` / `prev` are the values for `after` / `before`). The search returns `items` (each with `segments`: the text in pieces, plain and matching in turn), `authors`, `tags`, `total`, `page`, `pages`.

Every limited answer carries `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`; once the limit is reached the answer is `429` with `Retry-After`.

## Performance

Measured with the whole dataset (517,000 quotes, 70,000 authors, 147,000 tags) on a small server:

| What | API response time |
|-------|---------------|
| Lists (deep pages too), one quote, random quote, suggestions | 10–20 ms |
| Search, first page | mostly 110–450 ms |
| Search, further pages of the same query | ~30 ms |
| Search for a single very common word | up to ~1.5 s |

- **Paging without OFFSET:** lists go on from the last quote seen; the counts per author and tag are stored.
- **Search:** one FULLTEXT index (short and common words like "und", "to", "be" included); the best hits are found once and kept for five minutes. A query that is too broad is ended after 3 s with a message.
- **Known limit:** a phrase of nothing but very common words ("to be or not to be") does not reliably find the famous line.
- **A cache** for totals, lists and search hits; every change empties it, one made on the command line too (within a second).

## Security

- **CSP:** scripts by nonce only, styles from the site's own files only, no inline attributes; plus `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
- **Forms** are only accepted from the site's own address (`ORIGIN`); the session cookie is HttpOnly, `SameSite=Lax` and `Secure`.
- **Sessions:** 8 hours; signing out and a new password end every session of the admin. Passwords are stored with scrypt.
- **The API** publishes no port; its admin routes ask for the admin's session on every call, and the site does not pass them on to the outside. Everything under `/admin` sends anyone not signed in to the login page.
- **Rate limits:** sign-in (10 failed attempts/min per address and account, 30 per address), search (30/min) and the API for programs (30–120/min); reading pages is not limited.
- **Redirects** after sign-in and on a language switch only lead to pages of this site (`/\x`, `///x` and the like are refused).
- **Input:** search queries are text (no operators), colors only as hex values, backup files only under their own names; a backup is checked before it is restored (only `dump.sql`, no links, a matching version).
- **During a restore** the public API answers `503` instead of showing half the data.

## Configuration

All values are in `.env.example`; `docker-compose.yml` passes them to the containers.

| Variable | Purpose | Default |
|----------|---------|---------|
| `SECRET_KEY` | key for the sessions | — (required) |
| `DB_ROOT_PASSWORD` | MariaDB root password | — (required) |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | database and its user | `zitatdatenbank`, `zitate`, — (required) |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | admin on first start | `admin`, — (required) |
| `WEB_PORT` | host port of the site | `5000` |
| `BIND_ADDRESS` | host address the port is published on; `0.0.0.0`: reachable from other machines directly | `127.0.0.1` |
| `ORIGIN` | the address visitors use for the site | `http://localhost:5000` |
| `SESSION_COOKIE_SECURE` | `false`: session cookie over plain HTTP too (trusted network only) | `true` |
| `BEHIND_PROXY` | number of reverse proxies in front; `0`: the connection's own address | `0` |
| `LOG_LEVEL` | the API's log level | `INFO` |

Stack: MariaDB 12.3 · Python 3.15, FastAPI, SQLAlchemy 2, Alembic · Node 26, SvelteKit 3, Svelte 5, TypeScript. No CSS, UI or icon library, no web fonts.

## Operation

- **Backup and restore:** in the admin area under **Backup**. A backup holds quotes, authors and tags (not the settings and admins). A downloaded backup comes back by copying the file under its name (`zitate_backup_….tar.gz`) into `./backups`; it is then in the list, ready to restore. A backup fits the version of the app that made it.
- **Large imports** go through the command line (see [CLI](#cli-commands)); the site shows new quotes within a second.
- **Database directory:** `data/db/`. A version 2 install that still has it as `mariadb-data/` moves it with the stack down: `docker compose down && mv mariadb-data data/db`.
- **MariaDB upgrade:** the `db` service sets `MARIADB_AUTO_UPGRADE=1`; `data/db/` is upgraded on the first start with a newer major version. Take a verified dump first: a major upgrade cannot be rolled back.
- **Full-text search** needs the server options in `docker-compose.yml` (`--innodb-ft-min-token-size=2 --innodb-ft-enable-stopword=OFF`); with a MariaDB of your own they must be set there before the tables are created.

## Development

```bash
python3 -m venv .venv && .venv/bin/pip install --require-hashes --no-deps --no-cache-dir -r backend/requirements-dev.lock
(cd web && npm ci) && (cd e2e && npm ci && npx playwright install chromium)

scripts/test-db.sh up                                  # MariaDB in memory, 127.0.0.1:25610
(cd backend && ../.venv/bin/python -m pytest)          # API tests (MariaDB only; schema from the migrations)
.venv/bin/python -m pytest tests                       # guards: test hygiene, hand-kept lists
.venv/bin/ruff check . && .venv/bin/ruff format --check .
(cd web && npm run typecheck && npm run lint && npm run format:check && npm test && npm run build)
mise x uv@0.13.10 -- bash scripts/lock.sh . backend   # after changing a pyproject.toml
```

Dependencies are ranges in `pyproject.toml` (root: the guards, `backend/`: the API) and are installed only from the
hashed `requirements*.lock`.

Run it locally, against the test database:

```bash
export DB_URL='mysql+pymysql://zitate:test-db-not-a-secret@127.0.0.1:25610/zitatdatenbank?charset=utf8mb4' SECRET_KEY=dev
(cd backend && ../.venv/bin/python -m cli create-admin --username admin --password admin \
  && ../.venv/bin/python -m cli import-csv ../e2e/docs/fixtures/quotes-en.csv --language en --source Kaggle \
  && ../.venv/bin/uvicorn app:create_app --factory --port 8000) &
(cd web && API_URL=http://127.0.0.1:8000 npm run dev)   # http://localhost:5173
```

Layout: `backend/` (API, import, cleanup, backups, migrations, tests), `web/` (the site), `e2e/` (Playwright), `tests/` (guards), `scripts/`. The rules and pitfalls are in [`CLAUDE.md`](CLAUDE.md).

### E2E tests

The Playwright suite in `e2e/tests/` checks every page and feature in a browser against a throwaway stack built from the production images (compose project `zitatdatenbank_e2e`, `127.0.0.1:25600` only). What is covered by which test is listed in [`e2e/COVERAGE.md`](e2e/COVERAGE.md); the hand-overs from one person to the next (admin → visitor, file → import) in [`e2e/COVERAGE.c.md`](e2e/COVERAGE.c.md).

```bash
scripts/e2e.sh                      # the whole suite; the stack is removed afterwards
scripts/e2e.sh --grep backup        # Playwright arguments are passed through
```

## CLI commands

In the stack with `docker compose exec api python -m cli …`:

- `import-csv <path> --language de|en [--source …] [--default-tags "a,b"]`: import quotes from a CSV (columns `quote, author, category`; the folder `./data` is `/data` in the container)
- `import-quotes <path>`: import quotes from the German source's SQL dump
- `cleanup-quotes`: run the cleanup again (markup, authors, citations, duplicates)
- `create-admin --username X --password Y`: create an admin or set a new password (ends their sessions)

## Screenshots

The images come from the screenshot tour (`e2e/docs/`, Playwright):

```bash
scripts/docs-screenshots.sh                  # writes docs/screenshots/*.png
PORT_BASE=25620 scripts/docs-screenshots.sh /tmp/shots   # another port / target folder
```

- **Stack:** builds the images and starts a throwaway stack (compose project `zitatdatenbank_docs`, `127.0.0.1` only, no bind mounts, so no `data/data.tar.gz`).
- **Run:** imports ~100 sample quotes from `e2e/docs/fixtures/` and photographs every page and every theme.
- **On GitHub** the workflow **Docs screenshots** (Actions, manual) delivers the same images as an artifact.

## Data & Licences

- **German:** ~24,600 quotes from the [Zitatdatenbank on datenbörse.net](https://www.datenbörse.net/item/Zitatdatenbank), licence [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- **English:** ~493,000 quotes from [Quotes 500K (Kaggle)](https://www.kaggle.com/datasets/manann/quotes-500k), licence [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- The **Credits & License** page (`/credits`) names both sources and their licences.

## License

MIT - see [LICENSE](LICENSE).
