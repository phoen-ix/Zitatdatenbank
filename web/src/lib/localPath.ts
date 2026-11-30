/** `url` when it is a path on this site, else null: the only way a `next` or a Referer becomes a
 * redirect target. Browsers read a backslash as a slash, drop tabs and newlines, and take `//x` and
 * `///x` as host x, so those are refused rather than left to a URL parser alone. */
export function localPath(url: string | null | undefined): string | null {
  const path = (url ?? '').replaceAll('\\', '/');
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
  if (/[\x00-\x1f]/.test(path)) return null;
  return path;
}

/** The Referer as a path, when it points at this site (`origin`), else null. */
export function sameSiteReferrer(referer: string | null, origin: string): string | null {
  if (!referer) return null;
  try {
    const url = new URL(referer.replaceAll('\\', '/'));
    return url.origin === origin ? localPath(url.pathname + url.search) : null;
  } catch {
    return localPath(referer);
  }
}
