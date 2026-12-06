import { notFound, redirect } from 'next/navigation';
import { currentSession } from '@/lib/supabase-server';
import { parseId } from '@/lib/routes';

// Short link /t/123 → canonical /b/{board}/123
export default async function ThreadShortLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const threadId = parseId(id);
  if (threadId == null) notFound();
  const { sb } = await currentSession();
  const { data } = await sb.from('threads').select('id,board:boards(slug)').eq('id', threadId).maybeSingle();
  const slug = (data as unknown as { board: { slug: string } } | null)?.board.slug;
  if (!slug) notFound();
  redirect(`/b/${slug}/${id}`);
}
