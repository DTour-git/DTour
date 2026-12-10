export const threadHref = (t: { id: number; board: { slug: string } }) => `/b/${t.board.slug}/${t.id}`;
export const boardHref = (b: { slug: string; link_screen?: string | null }) =>
  b.link_screen === 'teams'
    ? '/teams'
    : b.link_screen === 'societies'
      ? '/societies'
      : b.link_screen === 'kahan'
        ? '/kahan-chalein'
        : `/b/${b.slug}`;

/** A thread id from the URL, or null when it isn't a positive whole number the database could hold (so the page can 404 instead of the query failing with a 500). */
export const parseId = (raw: string): number | null => (/^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : null);

/**
 * Handles and slugs are stored lowercase, so "/u/@Priya.S" or "/b/COE-SEM-3" would 404. This is the
 * stored form of what the URL holds (decoded, a leading "@" dropped, lowercased), for a page to redirect to
 * when it differs.
 */
export function canonicalSlug(raw: string) {
  let s = raw;
  try {
    s = decodeURIComponent(raw); // the page's params arrive still percent-encoded ("%40priya.s")
  } catch {}
  return s.trim().replace(/^@/, '').toLowerCase();
}

/**
 * The URL segment a page should be at for a raw param: the canonical slug, encoded. A page redirects
 * when this differs from the raw param; it's stable (feeding it back gives the same), so no loop.
 */
export const canonicalSegment = (raw: string) => encodeURIComponent(canonicalSlug(raw));

/** `path` with the page's query string kept, for a redirect. */
export function withQuery(path: string, query: Record<string, string | string[] | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) for (const one of [v ?? []].flat()) q.append(k, one);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
