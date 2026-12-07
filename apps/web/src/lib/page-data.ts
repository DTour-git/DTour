import 'server-only';
import { cache } from 'react';
import { getArticle, getBoard, getConfig, getLibrary, getProfile, getSubject, getThread, type FeedTab } from '@dtour/shared';
import { currentSession } from './supabase-server';

// Page data, memoised per request: a page's generateMetadata and the page itself call these with the
// same arguments, so the title and description cost no extra queries. They start from currentSession(),
// not currentUser(), so they don't wait for the profile row.

export const threadPage = cache(async (id: number) => {
  const { sb, user } = await currentSession();
  return getThread(sb, id, user?.userId ?? null);
});

export const boardPage = cache(async (slug: string, tab: FeedTab, limit: number) => {
  const { sb, user } = await currentSession();
  return getBoard(sb, slug, tab, limit, user?.userId ?? null);
});

export const articlePage = cache(async (slug: string) => {
  const { sb, user } = await currentSession();
  return getArticle(sb, slug, user?.userId ?? null, { pendingEdits: true });
});

export const profilePage = cache(async (handle: string) => {
  const { sb } = await currentSession();
  return getProfile(sb, handle);
});

export const subjectPage = cache(async (code: string) => {
  const { sb } = await currentSession();
  return getSubject(sb, code);
});

export const libraryPage = cache(async (branch: string, sem: number) => {
  const { sb } = await currentSession();
  return getLibrary(sb, branch, sem);
});

/** The app_config row (semester dates, masthead). The layout and the Today and Boards pages share one fetch. */
export const siteConfig = cache(async () => {
  const { sb } = await currentSession();
  return getConfig(sb);
});
