import 'server-only';
import { cache } from 'react';
import { getArticle, getBoard, getLibrary, getProfile, getSubject, getThread, type FeedTab } from '@dtour/shared';
import { currentUser } from './supabase-server';

// Page data, memoised per request: a page's generateMetadata and the page itself call these with the
// same arguments, so the title and description cost no extra queries.

export const threadPage = cache(async (id: number) => {
  const { sb, me } = await currentUser();
  return getThread(sb, id, me?.userId ?? null);
});

export const boardPage = cache(async (slug: string, tab: FeedTab, limit: number) => {
  const { sb } = await currentUser();
  return getBoard(sb, slug, tab, limit);
});

export const articlePage = cache(async (slug: string) => {
  const { sb, me } = await currentUser();
  return getArticle(sb, slug, me?.userId ?? null);
});

export const profilePage = cache(async (handle: string) => {
  const { sb } = await currentUser();
  return getProfile(sb, handle);
});

export const subjectPage = cache(async (code: string) => {
  const { sb } = await currentUser();
  return getSubject(sb, code);
});

export const libraryPage = cache(async (branch: string, sem: number) => {
  const { sb } = await currentUser();
  return getLibrary(sb, branch, sem);
});
