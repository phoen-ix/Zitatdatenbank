/* Saved quotes: their ids, in this browser's localStorage and nowhere else. Read after the page has
 * hydrated (the server knows nothing of them, so the first render shows none) and kept in step
 * between tabs. */

const KEY = 'favourites';
const MAX = 500;

let ids = $state<number[]>([]);
let ready = $state(false);

export function parse(raw: string | null): number[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(list)) return [];
    const ids = list.filter((id): id is number => Number.isSafeInteger(id) && (id as number) > 0);
    return ids.filter((id, i) => ids.indexOf(id) === i).slice(0, MAX);
  } catch {
    return [];
  }
}

function read(): void {
  try {
    ids = parse(localStorage.getItem(KEY));
  } catch {
    ids = []; // storage switched off: saving works for this page view only
  }
}

/** Call once in the browser (the root layout does). */
export function start(): () => void {
  read();
  ready = true;
  const sync = (event: StorageEvent) => {
    if (event.key === KEY) read();
  };
  window.addEventListener('storage', sync);
  return () => window.removeEventListener('storage', sync);
}

export const favourites = {
  /** False until the saved ids have been read: buttons that depend on them stay disabled until then. */
  get ready() {
    return ready;
  },
  get ids() {
    return ids;
  },
  has: (id: number) => ids.includes(id),
  toggle(id: number) {
    ids = ids.includes(id) ? ids.filter((other) => other !== id) : [id, ...ids].slice(0, MAX);
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      // see read()
    }
  },
  /** Forget ids whose quotes no longer exist. */
  keep(existing: number[]) {
    if (ids.some((id) => !existing.includes(id))) {
      ids = ids.filter((id) => existing.includes(id));
      try {
        localStorage.setItem(KEY, JSON.stringify(ids));
      } catch {
        // see read()
      }
    }
  },
};
