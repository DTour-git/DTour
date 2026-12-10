import type { MetadataRoute } from 'next';
import { getSitemapEntries } from '@dtour/shared';
import { supabaseServer } from '@/lib/supabase-server';
import { SITE_URL } from '@/lib/seo';

// Reading through supabaseServer() (it uses cookies()) makes this render per request instead of at build time,
// when there is no database to ask. A failed query throws: a 500 makes crawlers retry, where a quietly
// shortened list would be taken as complete.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { boards, articles, subjects, shelves, threads } = await getSitemapEntries(await supabaseServer());
  const enc = encodeURIComponent;
  return [
    // The section pages. Not the Lounge: a live chat with no lasting content to index. Not /library
    // either: it only redirects, to the member's own branch and semester (COE 1 for a crawler).
    ...['/', '/boards', '/wiki', '/societies', '/teams', '/kahan-chalein'].map((path) => ({ url: SITE_URL + path })),
    ...boards.map((b) => ({ url: `${SITE_URL}/b/${enc(b.slug)}` })),
    ...articles.map((a) => ({ url: `${SITE_URL}/wiki/${enc(a.slug)}`, lastModified: a.updated_at })),
    ...shelves.map((path) => ({ url: `${SITE_URL}/library/${path.split('/').map(enc).join('/')}` })),
    ...subjects.map((s) => ({ url: `${SITE_URL}/library/subject/${enc(s.code)}` })),
    ...threads.map((t) => ({ url: `${SITE_URL}/b/${enc(t.boardSlug)}/${t.id}`, lastModified: t.updated_at })),
  ];
}
