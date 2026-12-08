import { articleShareCard } from '@dtour/shared';
import { supabaseServer } from '@/lib/supabase-server';
import { ogImage } from '@/lib/og';

// The share image for a wiki guide without a cover: the Broadsheet card with "The Wiki" and its title.
// A route handler, not an opengraph-image file, because file-based metadata would replace a guide's cover.
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let res: Response | null = null;
  try {
    const card = await articleShareCard(await supabaseServer(), slug);
    if (card) res = await ogImage(card.title, 'The Wiki');
  } catch {
    /* fall through to the default card: a share image must never fail */
  }
  res ??= await ogImage('The campus, all in one place.');
  // A guide can be renamed, so don't let the card be cached forever (ImageResponse's default).
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  return new Response(res.body, { status: 200, headers });
}
