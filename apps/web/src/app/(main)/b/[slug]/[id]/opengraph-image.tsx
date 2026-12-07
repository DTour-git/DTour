import { threadShareCard } from '@dtour/shared';
import { supabaseServer } from '@/lib/supabase-server';
import { ogImage, size as imageSize, contentType as imageType } from '@/lib/og';

export const alt = 'DTour thread';
export const size = imageSize;
export const contentType = imageType;

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const card = await threadShareCard(await supabaseServer(), Number(id));
    if (card) return await ogImage(card.title, card.boardName ?? undefined);
  } catch {
    /* fall through to the default card: a share image must never fail */
  }
  return ogImage('The campus, all in one place.');
}
