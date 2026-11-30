import { execFileSync } from 'node:child_process';

/* The demo database the docs tour photographs and the e2e suite starts from: ~100 quotes from the
 * two real sources (fixtures/quotes-de.csv and quotes-en.csv, see fixtures/README.md), imported
 * with the app's own `python -m cli import-csv` and cleaned with `cleanup-quotes`, as a production
 * install's first start does, each with the language and source it gives its quotes.
 *
 * IDEMPOTENT: it imports only into an empty database. */

export const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME ?? 'admin';
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'docs-admin-not-a-secret';
/** The API, published on localhost by docker-compose.e2e.yml for the suite's helpers. */
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:25601';
export const API_CONTAINER = process.env.E2E_API_CONTAINER ?? 'zitatdatenbank_e2e-api';
export const DB_CONTAINER = process.env.E2E_DB_CONTAINER ?? 'zitatdatenbank_e2e-db';

const IMPORTS = [
  ['/fixtures/quotes-de.csv', 'de', 'Zitatdatenbank'],
  ['/fixtures/quotes-en.csv', 'en', 'Kaggle'],
] as const;

export interface ApiQuote {
  id: number;
  text: string;
  language: string;
  source: string | null;
  author: { id: number; name: string; quote_count: number; slug: string } | null;
  tags: { id: number; name: string; quote_count: number; slug: string }[];
}

/** What the public API lists for `params` (GET /api/v1/quotes). */
export async function apiQuotes(params: Record<string, string>): Promise<ApiQuote[]> {
  const res = await fetch(`${API_URL}/api/v1/quotes?${new URLSearchParams(params)}`);
  if (!res.ok) throw new Error(`[seed] /api/v1/quotes: HTTP ${res.status}`);
  return ((await res.json()) as { items: ApiQuote[] }).items;
}

export async function seedQuotes(): Promise<void> {
  if ((await apiQuotes({ limit: '1' })).length) return;
  for (const [csv, language, source] of IMPORTS) {
    const command = ['python', '-m', 'cli', 'import-csv', csv, '--language', language, '--source', source];
    execFileSync('docker', ['exec', API_CONTAINER, ...command], { stdio: 'inherit' });
  }
  // What a first start does after its import: the source's `"text" - author, work` becomes text and author.
  execFileSync('docker', ['exec', API_CONTAINER, 'python', '-m', 'cli', 'cleanup-quotes'], { stdio: 'inherit' });
}

/** The backup page shows the file's name and mtime and the log's timestamp,
 * all from the server clock: move them to a fixed date. */
export const BACKUP_NAME = 'zitate_backup_2026_06_15_08-00-00.tar.gz';
export function backdateBackups(): void {
  execFileSync('docker', [
    'exec',
    API_CONTAINER,
    'sh',
    '-c',
    `cd /backups && for f in zitate_backup_*.tar.gz; do [ "$f" = ${BACKUP_NAME} ] || mv "$f" ${BACKUP_NAME}; done && ` +
      `touch -d '2026-06-15 08:00:00' ${BACKUP_NAME}`,
  ]);
  const sql = `UPDATE backup_log SET ran_at = '2026-06-15 08:00:00', message = 'Backup created: ${BACKUP_NAME}'`;
  execFileSync('docker', [
    'exec',
    DB_CONTAINER,
    'sh',
    '-c',
    `mariadb -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE" -e "${sql}"`,
  ]);
}
