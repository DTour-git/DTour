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
