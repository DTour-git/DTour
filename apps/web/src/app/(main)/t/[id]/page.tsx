import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { threadBoardSlug } from '@dtour/shared';
import { currentSession } from '@/lib/supabase-server';
import { parseId } from '@/lib/routes';
import { NOT_FOUND } from '@/lib/seo';

// Short link /t/123 → canonical /b/{board}/123
const boardSlug = cache(async (id: string) => {
  const threadId = parseId(id);
  if (threadId == null) return null;
  const { sb } = await currentSession();
  return threadBoardSlug(sb, threadId);
});

// A missing thread's tab reads "Page not found", like every other missing page, not the site's title.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return (await boardSlug((await params).id)) ? {} : NOT_FOUND;
}

export default async function ThreadShortLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = await boardSlug(id);
  if (!slug) notFound();
  redirect(`/b/${slug}/${id}`);
}
