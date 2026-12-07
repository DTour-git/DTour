import { notFound, redirect } from 'next/navigation';
import { threadBoardSlug } from '@dtour/shared';
import { currentSession } from '@/lib/supabase-server';
import { parseId } from '@/lib/routes';

// Short link /t/123 → canonical /b/{board}/123
export default async function ThreadShortLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const threadId = parseId(id);
  if (threadId == null) notFound();
  const { sb } = await currentSession();
  const slug = await threadBoardSlug(sb, threadId);
  if (!slug) notFound();
  redirect(`/b/${slug}/${threadId}`);
}
