// Data access shared by web and mobile. Every function takes a Supabase client
// (server or browser on web, AsyncStorage-backed on mobile) so the queries,
// shapes and business rules live in one place.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { istDate, daysUntil, istInput, fromIstInput } from './format';
import { rank, titleWords, type SearchDoc, type SearchKind } from './fuzzy';
import type { Tint, Tone } from './tokens';

export type DB = SupabaseClient<Database>;
type Tables = Database['public']['Tables'];
export type ProfileRow = Tables['profiles']['Row'];
export type BoardRow = Tables['boards']['Row'];
export type CategoryRow = Tables['board_categories']['Row'];
export type SocietyRow = Tables['societies']['Row'];
export type PlaceRow = Tables['places']['Row'];
export type SubjectRow = Tables['subjects']['Row'];
export type BranchRow = Tables['branches']['Row'];
export type LibraryItemRow = Tables['library_items']['Row'];
export type ConfigRow = Tables['app_config']['Row'];

// ── View models ───────────────────────────────────────────────────────────
export interface PersonLite {
  id: string;
  handle: string;
  display_name: string | null;
  branch_code: string | null;
  grad_year: number | null;
  tint: Tint;
  karma: number;
}
export interface SocietyLite {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  icon: string;
  tint: string;
  verified: boolean;
}
export interface BoardLite {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  category_id: number;
  verified_only: boolean;
  parent_id: string | null;
}
export interface Attachment {
  name: string;
  size?: string;
  subject?: string;
  library_item_id?: number;
}

export interface ThreadCard {
  id: number;
  title: string;
  body: string;
  standfirst: string | null;
  kind: string;
  score: number;
  reply_count: number;
  created_at: string;
  tags: string[];
  attachment: Attachment | null;
  image_label: string | null;
  image_path: string | null;
  accepted_reply_id: number | null;
  board: BoardLite;
  author: PersonLite;
  society: SocietyLite | null;
  edited_at: string | null;
  poll_pct?: number | null;
}

export interface ReplyNode {
  id: number;
  thread_id: number;
  parent_id: number | null;
  body: string;
  score: number;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  author: PersonLite;
  society: SocietyLite | null;
  children: ReplyNode[];
  myVote: number;
}

/** Stands in for a deleted account: their posts stay with a null author (on delete set null). */
export const DELETED_PERSON: PersonLite = {
  id: '',
  handle: '[deleted user]',
  display_name: '[deleted user]',
  branch_code: null,
  grad_year: null,
  tint: 'neutral',
  karma: 0,
};
function withAuthor<T>(row: T, key: 'author' | 'editor' = 'author'): T {
  const r = row as Record<string, unknown> | null;
  return r && !r[key] ? ({ ...r, [key]: DELETED_PERSON } as T) : row;
}
/** "@handle" for a person, or "[deleted user]" with no @. */
export const atHandle = (p: { handle: string }) => (p.handle === DELETED_PERSON.handle ? p.handle : `@${p.handle}`);

const PERSON = 'id,handle,display_name,branch_code,grad_year,tint,karma';
const SOCIETY = 'id,slug,name,short_name,icon,tint,verified';
const BOARD = 'id,slug,name,short_name,category_id,verified_only,parent_id';
export const THREAD_SELECT =
  `id,title,body,standfirst,kind,score,reply_count,created_at,tags,attachment,image_label,image_path,accepted_reply_id,edited_at,` +
  `board:boards!inner(${BOARD}),author:profiles!threads_author_id_fkey(${PERSON}),society:societies(${SOCIETY})`;

type Ok<R> = R extends { data: infer D; error: null } ? D : never;
function must<R extends { data: unknown; error: { message: string; code?: string } | null }>(r: R): Ok<R> {
  if (r.error) throw new Error(dbErrorMessage(r.error));
  return r.data as Ok<R>;
}

/**
 * Every row of a query that can pass PostgREST's 1,000-row cap (`max_rows`), fetched a page at a
 * time. `page` builds the query for one range and must order it stably (end on a unique column).
 */
async function allRows<R extends { data: unknown[] | null; error: { message: string } | null }>(
  page: (from: number, to: number) => PromiseLike<R>,
): Promise<NonNullable<R['data']>> {
  const PAGE = 1000;
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    const got = must(await page(from, from + PAGE - 1)) as unknown[];
    rows.push(...got);
    if (got.length < PAGE) return rows as NonNullable<R['data']>;
  }
}

/** Length limits the database checks (check constraints by name), worded for the person writing. */
export const CHECK_MESSAGES: Record<string, string> = {
  replies_body_check: 'A reply can be up to 10,000 characters.',
  threads_title_check: 'A title needs 3 to 140 characters.',
  lounge_messages_body_check: 'A Lounge message can be up to 1,000 characters.',
  wiki_talk_body_length: 'A talk post can be up to 2,000 characters.',
  reports_details_check: 'Report details can be up to 500 characters.',
  suspensions_reason_check: 'Give a reason of 3 to 500 characters.',
  society_members_role_length: 'A role can be up to 40 characters.',
};

/**
 * The message to show for a failed query. Postgres wording for a refused length check or a
 * duplicate ("new row for relation … violates check constraint …") is replaced with a sentence a
 * member can act on; everything else, including the database's own DT403/DT429 messages, is kept.
 */
export function dbErrorMessage(error: { message: string; code?: string }): string {
  if (error.code === '23514') {
    const name = /constraint "([^"]+)"/.exec(error.message)?.[1];
    return (name && CHECK_MESSAGES[name]) ?? 'That doesn’t fit what DTour accepts here. Check its length and try again.';
  }
  if (error.code === '23505') return 'That already exists.';
  return error.message;
}

/** True for the database's "Slow down a little — try again in …" error (SQLSTATE DT429, see the rate_limits migration). */
export const isRateLimited = (e: unknown) => e instanceof Error && e.message.startsWith('Slow down a little');

/**
 * The error to show for a failed file upload. Storage reports a refusal from the database's upload
 * triggers only as "database error, code: DT429" (or DT403), without the message, so this words
 * them; any other error keeps Storage's own message.
 */
export function uploadError(message: string): Error {
  if (/\bDT429\b/.test(message)) return new Error("Slow down a little — you've uploaded a lot of files this hour. Try again later.");
  if (/\bDT403\b/.test(message)) return new Error("Your account is suspended, so you can't upload files right now.");
  return new Error(message);
}

/**
 * True when a request never reached the server (offline, DNS, timeout, aborted): the device's
 * problem, not a bug worth reporting. postgrest-js turns a failed fetch into "<ErrorName>: <message>"
 * (e.g. "TypeError: Failed to fetch", "TypeError: Network request failed"), which must() keeps;
 * database errors carry PostgREST's own message, and our own bugs have no name prefix.
 */
export const isNetworkError = (e: unknown) => e instanceof Error && /^(TypeError|FetchError|AbortError|TimeoutError): /.test(e.message);

/**
 * What to tell someone whose quick action (a vote, save, RSVP, heart) failed: a lost connection says
 * so, and anything the database refused gives its own sentence (a suspension, a rate limit…).
 */
export function failedBecause(what: string, e: unknown): string {
  if (isNetworkError(e) || !(e instanceof Error) || !e.message) return `Couldn’t ${what}. Check your connection and try again.`;
  return `Couldn’t ${what}. ${e.message}`;
}

// ── Session & config ──────────────────────────────────────────────────────
export interface Me {
  userId: string;
  email: string | null;
  profile: ProfileRow;
}

/** Who the session belongs to, from the JWT alone: no profile row, and normally no network. */
export interface SessionUser {
  userId: string;
  email: string | null;
}

// getClaims() verifies the JWT locally with the project's cached signing keys,
// saving the Auth round trip getUser() makes (it falls back to getUser() without WebCrypto).
export async function getSessionUser(sb: DB): Promise<SessionUser | null> {
  const { data } = await sb.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { userId: claims.sub, email: claims.email ?? null };
}

/** The signed-in user and their profile. Pass `session` when it is already known, to skip reading the JWT again. */
export async function getMe(sb: DB, session?: SessionUser | null): Promise<Me | null> {
  const s = session === undefined ? await getSessionUser(sb) : session;
  if (!s) return null;
  const profile = await getProfileById(sb, s.userId);
  if (!profile) return null;
  return { ...s, profile };
}

/** A profile row by user id; null when there is none (the account was deleted, or the dev database reset). */
export async function getProfileById(sb: DB, userId: string): Promise<ProfileRow | null> {
  return must(await sb.from('profiles').select('*').eq('id', userId).maybeSingle());
}

/** Registers this phone's Expo push token for the signed-in student, taking it over from whoever had it before (#44). */
export async function registerPushToken(sb: DB, token: string, platform: string) {
  must(await sb.rpc('register_push_token', { p_token: token, p_platform: platform }));
}

/** Removes a phone's push registration. Call while still signed in: RLS needs the session to delete the row. */
export async function removePushToken(sb: DB, token: string) {
  must(await sb.from('device_push_tokens').delete().eq('token', token));
}

export async function getConfig(sb: DB): Promise<ConfigRow | null> {
  return must(await sb.from('app_config').select('*').eq('id', 1).maybeSingle());
}

/** "End-sems in 19 days" — most specific upcoming exam window for the viewer. */
export async function getExamCountdown(sb: DB, profile: ProfileRow | null) {
  return pickExamCountdown(await getExamWindows(sb), profile);
}

/** Upcoming exam windows for everyone; `pickExamCountdown` chooses the viewer's. Split so the query needn't wait for the profile. */
export async function getExamWindows(sb: DB) {
  return must(await sb.from('exam_windows').select('*').gte('starts_on', istDate()).order('starts_on'));
}

export function pickExamCountdown(rows: Tables['exam_windows']['Row'][], profile: ProfileRow | null) {
  const pick =
    rows.find((w) => w.branch_code === profile?.branch_code && w.semester === profile?.semester) ??
    rows.find((w) => w.branch_code === profile?.branch_code && w.semester == null) ??
    rows.find((w) => w.branch_code == null);
  if (!pick) return null;
  return { label: pick.label, days: daysUntil(pick.starts_on), semester: profile?.semester ?? null };
}

export async function updateProfile(sb: DB, id: string, patch: Tables['profiles']['Update']) {
  return must(await sb.from('profiles').update(patch).eq('id', id).select('*').single());
}

// Same rule as the profiles.handle check constraint.
export const HANDLE_RE = /^[a-z0-9][a-z0-9._]{2,23}$/;
export const HANDLE_COOLDOWN_DAYS = 7;
export function normalizeHandle(raw: string) {
  return raw.trim().replace(/^@/, '').toLowerCase();
}
const HANDLE_RULE = 'Handles are 3–24 characters: lowercase letters, numbers, dots and underscores, starting with a letter or number.';
/** Returns a message explaining what's wrong with the handle's format, or null if it's valid. */
export function handleProblem(raw: string): string | null {
  return HANDLE_RE.test(normalizeHandle(raw)) ? null : HANDLE_RULE;
}

export type HandleStatus = 'invalid' | 'reserved' | 'taken' | 'held' | 'yours' | 'available';
/** Whether the signed-in student can use a handle, checked by the database. */
export async function handleStatus(sb: DB, raw: string): Promise<HandleStatus> {
  const h = normalizeHandle(raw);
  if (handleProblem(h)) return 'invalid';
  return must(await sb.rpc('handle_status', { p_handle: h })) as HandleStatus;
}
export function handleStatusMessage(status: HandleStatus, raw: string): string | null {
  const h = normalizeHandle(raw);
  switch (status) {
    case 'invalid':
      return HANDLE_RULE;
    case 'reserved':
      return `@${h} is reserved. Try another.`;
    case 'taken':
      return `@${h} is taken. Try another.`;
    case 'held':
      return `@${h} was someone’s handle recently and is held for them. Try another.`;
    default:
      return null;
  }
}
/** When this profile may change its handle again, or null if it can now. */
export function nextHandleChange(p: { onboarded: boolean; handle_changed_at: string | null }): Date | null {
  if (!p.handle_changed_at) return null;
  const next = new Date(Date.parse(p.handle_changed_at) + HANDLE_COOLDOWN_DAYS * 864e5);
  return next.getTime() > Date.now() ? next : null;
}
/** Checks and saves a new handle. Old @mentions are rewritten by the database. Returns the saved handle. */
export async function changeHandle(sb: DB, userId: string, raw: string) {
  const h = normalizeHandle(raw);
  const msg = handleStatusMessage(await handleStatus(sb, h), h);
  if (msg) throw new Error(msg);
  const { error } = await sb.from('profiles').update({ handle: h }).eq('id', userId);
  if (error) throw new Error(error.code === '23505' ? `@${h} is taken. Try another.` : error.message);
  return h;
}
/** Where an old handle points now (for /u/old-handle links), or null. */
export async function currentHandle(sb: DB, oldHandle: string) {
  const { data } = await sb.rpc('current_handle', { p_handle: normalizeHandle(oldHandle) });
  return (data as string | null) ?? null;
}

export async function getBranches(sb: DB) {
  return must(await sb.from('branches').select('*').order('sort'));
}

// ── Threads ───────────────────────────────────────────────────────────────
// Poll options come embedded in the thread query, so the leading option's share needs no second request.
function withPollPct(rows: (ThreadCard & { poll_options?: { votes: number }[] })[]): ThreadCard[] {
  return rows.map(({ poll_options: o = [], ...t }) => {
    if (t.kind !== 'poll') return t;
    const total = o.reduce((s, x) => s + x.votes, 0);
    return { ...t, poll_pct: total ? Math.round((Math.max(...o.map((x) => x.votes)) / total) * 100) : null };
  });
}

export type FeedTab = 'hot' | 'new' | 'top' | 'branch';

/** Hot = votes + replies, decayed by age (HN-style). */
export function hotness(t: { score: number; reply_count: number; created_at: string }) {
  const hours = (Date.now() - Date.parse(t.created_at)) / 3600e3;
  return (t.score + t.reply_count * 0.5) / Math.pow(hours + 2, 1.5);
}

export async function listThreads(
  sb: DB,
  opts: {
    tab?: FeedTab;
    categoryId?: number;
    boardIds?: string[];
    limit?: number;
    excludeNews?: boolean;
    branch?: string | null;
  },
) {
  const base = () => {
    let q = sb.from('threads').select(`${THREAD_SELECT},poll_options(votes)`);
    if (opts.excludeNews) q = q.neq('kind', 'news');
    if (opts.categoryId) q = q.eq('board.category_id', opts.categoryId);
    if (opts.boardIds) q = q.in('board_id', opts.boardIds);
    return q;
  };
  const cards = (data: unknown) => withPollPct(data as ThreadCard[]).map((t) => withAuthor(t));
  const tab = opts.tab ?? 'hot';
  const limit = opts.limit ?? 20;
  if (tab === 'hot') {
    // Hot ranks by votes and replies decayed by age, which the database can't sort by. Candidates are the
    // top threads by score *and* the newest ones: from score alone, a new thread could never get in until
    // it out-scored the all-time best, so Hot was really "Top, all time".
    const pool = Math.max(limit, 40);
    const [top, recent] = await Promise.all([
      base().order('score', { ascending: false }).order('created_at', { ascending: false }).limit(pool),
      base().order('created_at', { ascending: false }).limit(pool),
    ]);
    const byId = new Map<number, ThreadCard>();
    for (const t of [...cards(must(top)), ...cards(must(recent))]) byId.set(t.id, t);
    return [...byId.values()].sort((a, b) => hotness(b) - hotness(a)).slice(0, limit);
  }
  let q = base();
  if (tab === 'new') q = q.order('created_at', { ascending: false });
  else if (tab === 'top') q = q.gte('created_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('score', { ascending: false });
  else if (tab === 'branch' && opts.branch) {
    q = q.or(`tags.cs.{${opts.branch}},title.ilike.%${opts.branch}%`).order('score', { ascending: false });
  } else q = q.order('score', { ascending: false }).order('created_at', { ascending: false });
  const rows = cards(must(await q.limit(limit)));
  return rows;
}

// ── Today ─────────────────────────────────────────────────────────────────
export interface TimelineItem {
  id: number;
  starts_at: string;
  ends_at: string | null;
  title: string;
  short_title: string | null;
  sub: string | null;
  thread_id: number | null;
  society_post_id: number | null;
  state: 'past' | 'now' | 'next';
}

export async function getTimeline(sb: DB): Promise<TimelineItem[]> {
  const today = istDate();
  const start = new Date(`${today}T00:00:00+05:30`);
  const end = new Date(start.getTime() + 27 * 3600e3); // through 3 am, so "12 am" belongs to today
  // Ask for the fallback (latest five) at the same time, rather than after finding today empty.
  const [todays, latest] = await Promise.all([
    sb.from('campus_events').select('*').gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString()).order('starts_at'),
    sb.from('campus_events').select('*').order('starts_at', { ascending: false }).limit(5),
  ]);
  let rows = must(todays);
  if (!rows.length) rows = must(latest).reverse();
  const now = Date.now();
  return rows.map((r) => {
    const s = Date.parse(r.starts_at),
      e = r.ends_at ? Date.parse(r.ends_at) : s + 30 * 60e3;
    return { ...r, state: now >= s && now < e ? 'now' : now >= e ? 'past' : 'next' } as TimelineItem;
  });
}

/** The newest campus news story, for the app's Today tab. */
export async function getLeadStory(sb: DB) {
  return must(
    await sb
      .from('threads')
      .select(
        'id,title,created_at,reply_count,image_label,image_path,author:profiles!threads_author_id_fkey(handle),society:societies(verified)',
      )
      .eq('kind', 'news')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
}

export async function getToday(sb: DB, tab: FeedTab = 'hot', branch: string | null = null) {
  const [lead, timeline, feed, guide, desks, teams, openTeams, picks, posts, boardCount, societyCount] = await Promise.all([
    sb.from('threads').select(THREAD_SELECT).eq('kind', 'news').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    getTimeline(sb),
    listThreads(sb, { tab, excludeNews: true, limit: 1, branch }),
    sb
      .from('wiki_articles')
      .select('id,slug,title,editor_count,checked_at,cover_label,cover_path')
      .eq('status', 'published')
      .order('views_week', { ascending: false })
      .limit(1)
      .maybeSingle(),
    getDesks(sb),
    // Soonest deadline first, but never one that has passed: a team with a 2020 deadline would hold the slot forever (#28).
    sb
      .from('teams')
      .select('id,title,short_title,deadline_on,deadline_label,urgent,team_roles(name,filled,sort)')
      .or(`deadline_on.is.null,deadline_on.gte.${istDate()}`)
      .order('deadline_on', { nullsFirst: false })
      .limit(2),
    sb.from('teams').select('id', { count: 'exact', head: true }),
    sb.from('places').select('*').not('home_sort', 'is', null).order('home_sort').limit(3),
    getSocietyStrip(sb),
    sb.from('boards').select('id', { count: 'exact', head: true }).is('parent_id', null),
    sb.from('societies').select('id', { count: 'exact', head: true }),
  ]);
  return {
    lead: withAuthor(must(lead) as unknown as ThreadCard | null),
    timeline,
    featured: feed[0] ?? null,
    guide: must(guide),
    desks,
    teams: must(teams),
    openTeamCount: openTeams.count ?? 0,
    picks: must(picks),
    posts,
    boardCount: boardCount.count ?? 0,
    societyCount: societyCount.count ?? 0,
  };
}

/** Four board "desks": Campus, Padhai, Career, Bahar — top two threads each. */
const DESK_CATEGORIES = [1, 2, 3, 5];
export async function getDesks(sb: DB) {
  const [cats, ...lists] = await Promise.all([
    sb.from('board_categories').select('*').in('id', DESK_CATEGORIES).order('id'),
    ...DESK_CATEGORIES.map((id) => listThreads(sb, { categoryId: id, excludeNews: true, limit: 2 })),
  ]);
  return must(cats).map((c) => ({ category: c, threads: lists[DESK_CATEGORIES.indexOf(c.id)] }));
}

async function getSocietyStrip(sb: DB) {
  const rows = must(
    await sb.from('society_posts').select(`*,society:societies(${SOCIETY})`).order('created_at', { ascending: false }).limit(30),
  );
  const out: typeof rows = [];
  for (const k of ['event', 'recruiting', 'workshop', 'talk']) {
    const r = rows.find((x) => x.kind === k);
    if (r) out.push(r);
  }
  return out as unknown as SocietyPost[];
}

// ── Boards ────────────────────────────────────────────────────────────────
export interface BoardWithLatest extends BoardRow {
  children: BoardRow[];
  latest: ThreadCard | null;
  newCount: number;
}

export async function getBoardsIndex(sb: DB) {
  const [cats, boards, recent, members, newest, newCounts] = await Promise.all([
    sb.from('board_categories').select('*').order('id'),
    sb.from('boards').select('*').order('sort'),
    sb.from('threads').select(THREAD_SELECT).order('created_at', { ascending: false }).limit(200),
    sb.from('profiles').select('id', { count: 'exact', head: true }),
    sb.from('profiles').select('handle,branch_code,grad_year').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    sb.rpc('board_new_counts'),
  ]);
  const all = must(boards);
  const threads = (must(recent) as unknown as ThreadCard[]).map((t) => withAuthor(t));
  const nc = new Map((must(newCounts) ?? []).map((r) => [r.board_id, Number(r.n)]));
  const byId = new Map(all.map((b) => [b.id, b]));
  const rootOf = (id: string): string => {
    let b = byId.get(id);
    while (b?.parent_id) b = byId.get(b.parent_id);
    return b?.id ?? id;
  };
  const tops = all.filter((b) => !b.parent_id);
  const result: BoardWithLatest[] = tops.map((b) => {
    const descendants = all.filter((x) => x.id !== b.id && rootOf(x.id) === b.id).map((x) => x.id);
    const ids = new Set([b.id, ...descendants]);
    return {
      ...b,
      children: all.filter((x) => x.parent_id === b.id),
      latest: threads.find((t) => ids.has(t.board.id)) ?? null,
      newCount: [...ids].reduce((s, id) => s + (nc.get(id) ?? 0), 0),
    };
  });
  const totalPosts = all.filter((b) => !b.parent_id).reduce((s, b) => s + b.post_count, 0);
  return {
    categories: must(cats) as (CategoryRow & { tone: Tone })[],
    boards: result,
    members: members.count ?? 0,
    posts: totalPosts,
    newest: must(newest),
    newTotal: [...nc.values()].reduce((a, b) => a + b, 0),
  };
}

export async function markBoardsSeen(sb: DB, userId: string) {
  await sb.from('profiles').update({ boards_seen_at: new Date().toISOString() }).eq('id', userId);
}

export const PAGE_SIZE = 40;
/** The most threads a board's list shows ("Load more" stops there; older threads are found by search). */
export const FEED_MAX = 400;
/** Pass `userId` to also learn whether they joined the board (`joined`), in the same round as the threads. */
export async function getBoard(sb: DB, slug: string, tab: FeedTab = 'hot', limit = PAGE_SIZE, userId: string | null = null) {
  // All boards and categories are small tables: load them together, then pick this board out.
  const [boards, cats] = await Promise.all([sb.from('boards').select('*'), sb.from('board_categories').select('*')]);
  const all = must(boards);
  const board = all.find((b) => b.slug === slug);
  if (!board) return null;
  const category = must(cats).find((c) => c.id === board.category_id) as (CategoryRow & { tone: Tone }) | undefined;
  if (!category) throw new Error(`Category ${board.category_id} for board ${board.slug} not found`);
  const desc = (id: string): string[] => all.filter((b) => b.parent_id === id).flatMap((b) => [b.id, ...desc(b.id)]);
  const ids = [board.id, ...desc(board.id)];
  const [threads, path, joined] = await Promise.all([
    listThreads(sb, { tab, boardIds: ids, limit: limit + 1 }),
    boardAncestors(sb, board.id, all),
    userId ? sb.from('board_members').select('board_id').eq('board_id', board.id).eq('user_id', userId).maybeSingle() : null,
  ]);
  return {
    board,
    joined: !!joined?.data,
    threads: threads.slice(0, limit),
    hasMore: threads.length > limit,
    category,
    path,
    children: all.filter((b) => b.parent_id === board.id).sort((a, b) => a.sort - b.sort),
  };
}

async function boardAncestors(sb: DB, id: string, all?: BoardRow[]) {
  const boards = all ?? must(await sb.from('boards').select('*'));
  const byId = new Map(boards.map((b) => [b.id, b]));
  const out: BoardRow[] = [];
  let b = byId.get(id);
  while (b) {
    out.unshift(b);
    b = b.parent_id ? byId.get(b.parent_id) : undefined;
  }
  return out;
}

/** Joins or leaves a board. Throws when the database refuses; joining twice is fine. */
export async function setBoardJoined(sb: DB, boardId: string, userId: string, join: boolean) {
  if (join)
    must(
      await sb
        .from('board_members')
        .upsert({ board_id: boardId, user_id: userId }, { onConflict: 'board_id,user_id', ignoreDuplicates: true }),
    );
  else must(await sb.from('board_members').delete().eq('board_id', boardId).eq('user_id', userId));
}

/** Who wrote a thread's accepted answer, for "Answered by …": the society it was posted as, else "@handle". */
export function acceptedByName(a: { society: { name: string } | null; author: { handle: string } | null }): string {
  return a.society?.name ?? atHandle(a.author ?? DELETED_PERSON);
}

/** "Answered by …" for a thread card, or null when the thread has no accepted answer. */
export async function getAcceptedBy(sb: DB, threadId: number): Promise<string | null> {
  const row = must(
    await sb
      .from('threads')
      .select('accepted:replies!threads_accepted_fk(society:societies(name),author:profiles!replies_author_id_fkey(handle))')
      .eq('id', threadId)
      .maybeSingle(),
  );
  return row?.accepted ? acceptedByName(row.accepted) : null;
}

/** The board a thread lives on, for the /t/{id} short link; null when there's no such thread. */
export async function threadBoardSlug(sb: DB, threadId: number): Promise<string | null> {
  const row = must(await sb.from('threads').select('board:boards(slug)').eq('id', threadId).maybeSingle());
  return row?.board?.slug ?? null;
}

/** A thread's title and board name, for its share image; null when there's no such thread. */
export async function threadShareCard(sb: DB, threadId: number): Promise<{ title: string; boardName: string | null } | null> {
  const row = must(await sb.from('threads').select('title,board:boards(name)').eq('id', threadId).maybeSingle());
  return row && { title: row.title, boardName: row.board?.name ?? null };
}

/** What a wiki guide's share image shows: its title. Null when there's no such guide (or RLS hides a pending one). */
export async function articleShareCard(sb: DB, slug: string): Promise<{ title: string } | null> {
  return must(await sb.from('wiki_articles').select('title').eq('slug', slug).maybeSingle());
}

/**
 * Everything public the sitemap lists. Pending and demo content stay out (removed threads are
 * deleted rows). Supabase returns at most 1000 rows per request, so threads are read in pages.
 * Throws on any failed query: a shortened list would be taken by crawlers as complete.
 */
export async function getSitemapEntries(sb: DB) {
  const [boards, articles, subjects] = await Promise.all([
    sb.from('boards').select('slug').is('link_screen', null),
    sb.from('wiki_articles').select('slug,updated_at').eq('status', 'published').eq('is_demo', false),
    sb.from('subjects').select('code,branch_code,semester'),
  ]);
  const threads: { id: number; updated_at: string; boardSlug: string }[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const rows = must(
      await sb
        .from('threads')
        .select('id,updated_at,board:boards(slug)')
        .eq('is_demo', false)
        .order('id')
        .range(from, from + PAGE - 1),
    );
    for (const t of rows) if (t.board) threads.push({ id: t.id, updated_at: t.updated_at, boardSlug: t.board.slug });
    if (rows.length < PAGE) break;
  }
  // The library's branch-and-semester pages that have subjects (empty ones aren't worth indexing).
  const shelves = [...new Set(must(subjects).map((s) => `${s.branch_code}/${s.semester}`))].sort();
  return { boards: must(boards), articles: must(articles), subjects: must(subjects), shelves, threads };
}

// ── Thread page ───────────────────────────────────────────────────────────
export async function getThread(sb: DB, id: number, userId: string | null) {
  // One round of parallel requests. Poll options come embedded in the thread row (an empty list for
  // other kinds), and "Related in Library" starts as soon as the thread row, which names the subject,
  // arrives, while the other queries are still in flight.
  const threadP = Promise.resolve(
    sb
      .from('threads')
      .select(`${THREAD_SELECT},is_demo,poll_options(*)`)
      .eq('id', id)
      .order('sort', { referencedTable: 'poll_options' })
      .maybeSingle(),
  );
  // Both start as soon as the thread row is in, alongside the other queries: Related in Library, and
  // the attached file's subject, for its "Library › COE › Sem 3" path.
  const relatedP = threadP.then(({ data }) => {
    const a = (data as unknown as ThreadCard | null)?.attachment;
    return a?.subject
      ? Promise.all([
          sb
            .from('library_items')
            .select('id,title,kind,format,subject_code')
            .eq('subject_code', a.subject)
            .neq('id', a.library_item_id ?? -1)
            .order('downloads_week', { ascending: false })
            .limit(3),
          sb.from('subjects').select('branch_code,semester').eq('code', a.subject).maybeSingle(),
        ])
      : null;
  });
  const [threadRes, replies, myVote, saved, replyVotes, boards, joinedBoards, myPoll, wiki, lounge, related] = await Promise.all([
    threadP,
    // A long thread can pass the 1,000-row cap, so replies (and the member's votes on them) are paged.
    allRows((from, to) =>
      sb
        .from('replies')
        .select(
          `id,thread_id,parent_id,body,score,created_at,edited_at,deleted_at,author:profiles!replies_author_id_fkey(${PERSON}),society:societies(${SOCIETY})`,
        )
        .eq('thread_id', id)
        .order('created_at')
        .order('id')
        .range(from, to),
    ),
    userId ? sb.from('thread_votes').select('value').eq('thread_id', id).eq('user_id', userId).maybeSingle() : null,
    userId ? sb.from('saves').select('thread_id').eq('thread_id', id).eq('user_id', userId).maybeSingle() : null,
    userId
      ? allRows((from, to) =>
          sb
            .from('reply_votes')
            .select('reply_id,value,replies!inner(thread_id)')
            .eq('user_id', userId)
            .eq('replies.thread_id', id)
            .order('reply_id')
            .range(from, to),
        )
      : null,
    sb.from('boards').select('*'),
    userId ? sb.from('board_members').select('board_id').eq('user_id', userId) : null,
    userId ? sb.from('poll_votes').select('option_id').eq('thread_id', id).eq('user_id', userId).maybeSingle() : null,
    sb
      .from('wiki_articles')
      .select('slug,title,editor_count,checked_at')
      .eq('status', 'published')
      .order('views_week', { ascending: false })
      .limit(1)
      .maybeSingle(),
    sb.from('lounge_messages').select('id,room_slug').eq('promoted_thread_id', id).maybeSingle(),
    relatedP,
  ]);
  const row = must(threadRes) as unknown as (ThreadCard & { is_demo: boolean; poll_options: Tables['poll_options']['Row'][] }) | null;
  if (!row) return null;
  const { poll_options: poll, is_demo: isDemo, ...rest } = row;
  const thread = withAuthor(rest as ThreadCard);
  const all = must(boards);
  const path = await boardAncestors(sb, thread.board.id, all);
  const board = all.find((b) => b.id === thread.board.id);
  if (!board) throw new Error(`Board ${thread.board.id} not found`);
  const rv = new Map((replyVotes ?? []).map((r) => [r.reply_id, r.value]));
  const flat = (replies as unknown as Omit<ReplyNode, 'children' | 'myVote'>[]).map((r) => ({
    ...withAuthor(r),
    children: [] as ReplyNode[],
    myVote: rv.get(r.id) ?? 0,
  }));
  const byId = new Map(flat.map((r) => [r.id, r]));
  const roots: ReplyNode[] = [];
  for (const r of flat) (r.parent_id && byId.get(r.parent_id) ? byId.get(r.parent_id)!.children : roots).push(r);
  return {
    thread,
    /** Demo content: kept out of search engines. */
    isDemo,
    replies: roots,
    replyCount: flat.length,
    myVote: myVote?.data?.value ?? 0,
    saved: !!saved?.data,
    path,
    board,
    joined: !!joinedBoards && must(joinedBoards).some((j) => j.board_id === board.id),
    poll: thread.kind === 'poll' ? poll : null,
    myPollOption: myPoll?.data?.option_id ?? null,
    related: related ? must(related[0]) : [],
    /** Where the attached file lives in the Library, e.g. { branch: 'COE', semester: 3 }. */
    attachmentPlace:
      related?.[1].data?.branch_code && related[1].data.semester != null
        ? { branch: related[1].data.branch_code, semester: related[1].data.semester }
        : null,
    wiki: must(wiki),
    fromLounge: lounge?.data ?? null,
  };
}

export function sortReplies(nodes: ReplyNode[], by: 'best' | 'newest' | 'oldest', acceptedId: number | null): ReplyNode[] {
  const cmp = (a: ReplyNode, b: ReplyNode) => {
    if (by === 'best') {
      if (a.id === acceptedId) return -1;
      if (b.id === acceptedId) return 1;
      return b.score - a.score;
    }
    const d = Date.parse(a.created_at) - Date.parse(b.created_at);
    return by === 'oldest' ? d : -d;
  };
  return [...nodes].sort(cmp).map((n) => ({ ...n, children: sortReplies(n.children, 'oldest', null) }));
}

export async function voteThread(sb: DB, id: number, value: -1 | 0 | 1) {
  return must(await sb.rpc('set_thread_vote', { p_thread: id, p_value: value }));
}
export async function voteReply(sb: DB, id: number, value: -1 | 0 | 1) {
  return must(await sb.rpc('set_reply_vote', { p_reply: id, p_value: value }));
}
/**
 * Saves a thread or takes it out of saved. Throws when the database refuses (the callers put the
 * button back and say why); before, a failed save looked like it worked. Saving twice is fine.
 */
export async function setSaved(sb: DB, threadId: number, userId: string, save: boolean) {
  if (save)
    must(
      await sb.from('saves').upsert({ thread_id: threadId, user_id: userId }, { onConflict: 'user_id,thread_id', ignoreDuplicates: true }),
    );
  else must(await sb.from('saves').delete().eq('thread_id', threadId).eq('user_id', userId));
}
export async function acceptReply(sb: DB, threadId: number, replyId: number | null) {
  must(await sb.rpc('accept_reply', { p_thread: threadId, p_reply: replyId as number }));
}
export async function postReply(
  sb: DB,
  input: { threadId: number; userId: string; body: string; parentId?: number | null; societyId?: string | null },
) {
  return must(
    await sb
      .from('replies')
      .insert({
        thread_id: input.threadId,
        author_id: input.userId,
        body: input.body.trim(),
        parent_id: input.parentId ?? null,
        society_id: input.societyId ?? null,
      })
      .select('id')
      .single(),
  );
}

// ── Editing and deleting your own posts ───────────────────────────────────
export async function editThread(sb: DB, id: number, patch: { title: string; body: string }) {
  const before = await sb.from('threads').select('body').eq('id', id).maybeSingle();
  must(await sb.from('threads').update({ title: patch.title.trim(), body: patch.body.trim() }).eq('id', id).select('id').single());
  await removeUnusedMedia(sb, [before.data?.body]);
}
/** The media files ("<user id>/<file>") that texts point at: image markdown, covers, posters. */
/**
 * Runs `save` for a post whose photo (a cover, poster or place photo) was just uploaded, at `url`. If
 * the save fails (a rate limit, a suspension, a lost connection), the photo is removed again, so it
 * doesn't sit unused in storage; the save's error is what the caller sees.
 */
export async function saveWithUpload<T>(sb: DB, url: string | null, save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (e) {
    const paths = url ? mediaPaths([url]) : [];
    if (paths.length)
      await sb.storage
        .from('media')
        .remove(paths)
        .catch(() => undefined);
    throw e;
  }
}

export function mediaPaths(texts: (string | null | undefined)[]): string[] {
  const found = new Set<string>();
  for (const t of texts) {
    for (const m of (t ?? '').matchAll(/\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+)/g))
      found.add(m[1]);
  }
  return [...found];
}
/**
 * After a delete, or an edit that took images out: removes the signed-in member's images that the old
 * text showed and nothing left on DTour uses (my_unused_media(), as account deletion does), so a deleted
 * photo stops being public. Someone else's images are never touched (storage RLS), and an image still
 * shown elsewhere, or kept in one of the member's drafts, stays. Best effort: the write has already
 * happened, so a failure here is not reported to the member.
 */
async function removeUnusedMedia(sb: DB, texts: (string | null | undefined)[]) {
  const used = mediaPaths(texts);
  if (!used.length) return;
  try {
    const [unusedRes, draftsRes] = await Promise.all([sb.rpc('my_unused_media'), sb.from('drafts').select('body')]);
    const unused = new Set(must(unusedRes) as unknown as string[]);
    // my_unused_media() doesn't look at drafts: account deletion removes them anyway.
    const inDrafts = new Set(mediaPaths(must(draftsRes).map((d) => d.body)));
    const gone = used.filter((p) => unused.has(p) && !inDrafts.has(p));
    if (gone.length) await sb.storage.from('media').remove(gone);
  } catch {
    // Left for a later delete, or account deletion, to clear.
  }
}
export async function deleteThread(sb: DB, id: number) {
  const rows = must(await sb.from('threads').delete().eq('id', id).select('body,image_path'));
  await removeUnusedMedia(
    sb,
    rows.flatMap((r) => [r.body, r.image_path]),
  );
}
export async function editReply(sb: DB, id: number, body: string) {
  const before = await sb.from('replies').select('body').eq('id', id).maybeSingle();
  must(await sb.from('replies').update({ body: body.trim() }).eq('id', id).select('id').single());
  await removeUnusedMedia(sb, [before.data?.body]);
}
/** Removes the reply, or blanks it to "[deleted]" when others replied under it. */
export async function deleteReply(sb: DB, id: number) {
  const before = await sb.from('replies').select('body').eq('id', id).maybeSingle();
  must(await sb.rpc('delete_reply', { p_reply: id }));
  await removeUnusedMedia(sb, [before.data?.body]);
}

// ── Reports ───────────────────────────────────────────────────────────────
export type ReportReason = 'spam' | 'harassment' | 'misinformation' | 'inappropriate' | 'other';
export const REPORT_REASONS: [ReportReason, string][] = [
  ['spam', 'Spam or ads'],
  ['harassment', 'Harassment or hate'],
  ['misinformation', 'False or misleading'],
  ['inappropriate', 'Inappropriate content'],
  ['other', 'Something else'],
];
export type ReportTarget = { threadId: number } | { replyId: number } | { loungeMessageId: number } | { wikiTalkId: number };

/** Returns false when you had already reported this. */
export async function reportContent(sb: DB, i: { userId: string; target: ReportTarget; reason: ReportReason; details?: string }) {
  const t = i.target;
  const { error } = await sb.from('reports').insert({
    reporter_id: i.userId,
    reason: i.reason,
    details: i.details?.trim() || null,
    thread_id: 'threadId' in t ? t.threadId : null,
    reply_id: 'replyId' in t ? t.replyId : null,
    lounge_message_id: 'loungeMessageId' in t ? t.loungeMessageId : null,
    wiki_talk_id: 'wikiTalkId' in t ? t.wikiTalkId : null,
  });
  if (error?.code === '23505') return false;
  if (error) throw new Error(error.message);
  return true;
}

export interface OpenReport {
  key: string;
  count: number;
  reasons: string[];
  details: string[];
  first_at: string;
  ids: number[];
  kind: 'thread' | 'reply' | 'lounge' | 'talk';
  title: string;
  body: string;
  route: string;
  author: PersonLite | null;
}
export async function getOpenReports(sb: DB): Promise<OpenReport[]> {
  const rows = must(
    await sb
      .from('reports')
      .select(
        `id,reason,details,created_at,thread_id,reply_id,lounge_message_id,wiki_talk_id,` +
          `thread:threads(id,title,body,author:profiles!threads_author_id_fkey(${PERSON})),` +
          `reply:replies(id,body,thread_id,author:profiles!replies_author_id_fkey(${PERSON})),` +
          `message:lounge_messages(id,body,room_slug,author:profiles!lounge_messages_author_id_fkey(${PERSON})),` +
          `talk:wiki_talk(id,body,article:wiki_articles(slug,title),author:profiles!wiki_talk_author_id_fkey(${PERSON}))`,
      )
      .eq('status', 'open')
      .order('created_at'),
  ) as unknown as {
    id: number;
    reason: string;
    details: string | null;
    created_at: string;
    thread_id: number | null;
    reply_id: number | null;
    lounge_message_id: number | null;
    wiki_talk_id: number | null;
    thread: { id: number; title: string; body: string; author: PersonLite } | null;
    reply: { id: number; body: string; thread_id: number; author: PersonLite } | null;
    message: { id: number; body: string; room_slug: string; author: PersonLite } | null;
    talk: { id: number; body: string; article: { slug: string; title: string } | null; author: PersonLite } | null;
  }[];
  const groups = new Map<string, OpenReport>();
  for (const r of rows) {
    const key = r.thread_id
      ? `t${r.thread_id}`
      : r.reply_id
        ? `r${r.reply_id}`
        : r.wiki_talk_id
          ? `w${r.wiki_talk_id}`
          : `m${r.lounge_message_id}`;
    let g = groups.get(key);
    if (!g) {
      g = r.thread
        ? ({
            kind: 'thread',
            title: r.thread.title,
            body: r.thread.body,
            route: `/t/${r.thread.id}`,
            author: r.thread.author ?? DELETED_PERSON,
          } as OpenReport)
        : r.reply
          ? ({
              kind: 'reply',
              title: 'Reply',
              body: r.reply.body,
              route: `/t/${r.reply.thread_id}`,
              author: r.reply.author ?? DELETED_PERSON,
            } as OpenReport)
          : r.wiki_talk_id
            ? ({
                kind: 'talk',
                title: `Wiki talk · ${r.talk?.article?.title ?? ''}`,
                body: r.talk?.body ?? '',
                route: `/wiki/${r.talk?.article?.slug ?? ''}?tab=talk`,
                author: r.talk ? (r.talk.author ?? DELETED_PERSON) : null,
              } as OpenReport)
            : ({
                kind: 'lounge',
                title: `Lounge · #${r.message?.room_slug ?? ''}`,
                body: r.message?.body ?? '',
                route: '/lounge',
                author: r.message ? (r.message.author ?? DELETED_PERSON) : null,
              } as OpenReport);
      Object.assign(g, { key, count: 0, reasons: [], details: [], first_at: r.created_at, ids: [] });
      groups.set(key, g);
    }
    g.count++;
    g.ids.push(r.id);
    if (!g.reasons.includes(r.reason)) g.reasons.push(r.reason);
    if (r.details) g.details.push(r.details);
  }
  return [...groups.values()];
}
/** How many reported posts are waiting (for the moderator badge). */
export async function openReportCount(sb: DB) {
  const { count } = await sb.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'open');
  return count ?? 0;
}
/** Dismiss the reports, or remove the reported content. */
export async function resolveReport(sb: DB, reportId: number, remove: boolean) {
  must(await sb.rpc('resolve_report', { p_report: reportId, p_remove: remove }));
}
/** Votes, or moves your vote to another option, in one step: a failure leaves your earlier vote as it was. */
export async function votePoll(sb: DB, threadId: number, optionId: number) {
  must(await sb.rpc('set_poll_vote', { p_thread: threadId, p_option: optionId }));
}

// ── Composer ──────────────────────────────────────────────────────────────
export type PostType = 'thread' | 'question' | 'article' | 'team' | 'poll' | 'event';

/** "Already asked?": ranked threads and published wiki guides for a draft title (full-text + trigram, see `similar_threads`). */
export async function similarThreads(sb: DB, title: string, limit = 3) {
  if (!titleWords(title).length) return [];
  const rows = must(await sb.rpc('similar_threads', { q: title, p_limit: limit }));
  return rows.map((x) =>
    x.kind === 'wiki'
      ? { title: x.title, sub: `Wiki · ${x.editor_count} editors`, route: `/wiki/${x.slug}` }
      : { title: x.title, sub: `${x.board_name} · ${x.score} votes · ${x.reply_count} replies`, route: `/t/${x.id}` },
  );
}

export interface NewThreadInput {
  userId: string;
  boardId: string;
  kind: 'thread' | 'question' | 'poll';
  title: string;
  body: string;
  tags: string[];
  pollOptions?: string[];
  pollDays?: number;
  societyId?: string | null;
  notifyOnReply?: boolean;
}
/** Removes a row this member just created whose follow-up writes failed. Best effort: the first error is what they see. */
async function undoCreate(sb: DB, table: 'threads' | 'teams', id: number) {
  await sb.from(table).delete().eq('id', id);
}

export async function createThread(sb: DB, i: NewThreadInput) {
  const row = must(
    await sb
      .from('threads')
      .insert({
        board_id: i.boardId,
        author_id: i.userId,
        kind: i.kind,
        title: i.title.trim(),
        body: i.body,
        tags: i.tags,
        society_id: i.societyId ?? null,
        notify_on_reply: i.notifyOnReply ?? true,
        poll_closes_at: i.kind === 'poll' ? new Date(Date.now() + (i.pollDays ?? 3) * 864e5).toISOString() : null,
      })
      .select('id')
      .single(),
  );
  if (i.kind === 'poll' && i.pollOptions?.length) {
    const options = await sb
      .from('poll_options')
      .insert(i.pollOptions.filter(Boolean).map((label, k) => ({ thread_id: row.id, label, sort: k })));
    // A poll without its options can't be voted on: take the thread down again, so a retry doesn't leave two.
    if (options.error) await undoCreate(sb, 'threads', row.id);
    must(options);
  }
  return row.id;
}

export async function isModerator(sb: DB) {
  return !!must(await sb.rpc('is_moderator'));
}

/** New guides go to the moderation queue (moderators publish directly). Returns the slug. */
export async function createWikiArticle(
  sb: DB,
  i: {
    userId: string;
    title: string;
    body: string;
    dek?: string;
    categoryId?: number | null;
    boardId?: string | null;
    coverPath?: string | null;
  },
) {
  const mod = await isModerator(sb);
  const base = i.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  const words = i.body.split(/\s+/).filter(Boolean).length;
  const row = must(
    await sb
      .from('wiki_articles')
      .insert({
        slug,
        title: i.title.trim(),
        body: i.body,
        dek: i.dek ?? null,
        cover_path: i.coverPath ?? null,
        category_id: i.categoryId ?? null,
        board_id: i.boardId ?? null,
        started_by: i.userId,
        read_minutes: Math.max(1, Math.round(words / 220)),
        status: mod ? 'published' : 'pending',
      })
      .select('id,slug')
      .single(),
  );
  must(
    await sb.from('wiki_revisions').insert({
      article_id: row.id,
      editor_id: i.userId,
      summary: 'started the article',
      delta_words: words,
      body: i.body,
      status: mod ? 'published' : 'suggested',
    }),
  );
  return row.slug;
}

export async function createTeam(
  sb: DB,
  i: {
    userId: string;
    category: string;
    eventName: string;
    title: string;
    description: string;
    deadlineOn: string | null;
    roles: { name: string; filled: boolean }[];
  },
) {
  const row = must(
    await sb
      .from('teams')
      .insert({
        owner_id: i.userId,
        category: i.category,
        event_name: i.eventName,
        title: i.title,
        description: i.description,
        deadline_on: i.deadlineOn,
      })
      .select('id')
      .single(),
  );
  // Its roles and its owner's membership come in separate requests. If one fails, the team is taken
  // down again: a team without its roles or owner looks open to everyone, and a retry would post two.
  const rest = async () => {
    if (i.roles.length)
      must(
        await sb
          .from('team_roles')
          .insert(
            i.roles.map((r, k) => ({ team_id: row.id, name: r.name, filled: r.filled, filled_by: r.filled ? i.userId : null, sort: k })),
          ),
      );
    must(await sb.from('team_members').insert({ team_id: row.id, user_id: i.userId }));
  };
  try {
    await rest();
  } catch (e) {
    await undoCreate(sb, 'teams', row.id);
    throw e;
  }
  return row.id;
}

export async function createSocietyPost(
  sb: DB,
  i: {
    userId: string;
    societyId: string;
    kind: string;
    title: string;
    body: string;
    whenLabel: string;
    whereLabel: string;
    startsAt?: string | null;
    applyUrl?: string | null;
    posterPath?: string | null;
  },
) {
  const applyUrl = i.applyUrl?.trim() || null;
  if (applyUrl && !/^https?:\/\//i.test(applyUrl)) throw new Error('Application link must start with https:// or http://.');
  return must(
    await sb
      .from('society_posts')
      .insert({
        society_id: i.societyId,
        author_id: i.userId,
        kind: i.kind,
        title: i.title,
        body: i.body,
        when_label: i.whenLabel,
        short_when: i.whenLabel,
        where_label: i.whereLabel || null,
        starts_at: i.startsAt ?? null,
        apply_url: applyUrl,
        poster_path: i.posterPath ?? null,
      })
      .select('id')
      .single(),
  ).id;
}

export async function myPostingSocieties(sb: DB, userId: string) {
  const rows = must(await sb.from('society_members').select(`society:societies(${SOCIETY})`).eq('user_id', userId).eq('can_post', true));
  return (rows as unknown as { society: SocietyLite }[]).map((r) => r.society);
}

// ── Society management (#62): leads manage their society; anyone can leave ──
export interface SocietyMember {
  user_id: string;
  role: string;
  can_post: boolean;
  is_lead: boolean;
  person: PersonLite;
}
export interface MySociety {
  role: string;
  can_post: boolean;
  is_lead: boolean;
  society: SocietyLite;
  members: SocietyMember[];
}
/** The societies I belong to; for those I lead, with their members (leads first). */
export async function getMySocieties(sb: DB, userId: string): Promise<MySociety[]> {
  const mine = must(
    await sb.from('society_members').select(`role,can_post,is_lead,society:societies(${SOCIETY})`).eq('user_id', userId),
  ) as unknown as Omit<MySociety, 'members'>[];
  const led = mine.filter((m) => m.is_lead).map((m) => m.society.id);
  const all = led.length
    ? (must(
        await sb
          .from('society_members')
          .select(`society_id,user_id,role,can_post,is_lead,person:profiles(${PERSON})`)
          .in('society_id', led)
          .order('is_lead', { ascending: false }),
      ) as unknown as (SocietyMember & { society_id: string })[])
    : [];
  return mine
    .map((m) => ({ ...m, members: all.filter((x) => x.society_id === m.society.id) }))
    .sort((a, b) => a.society.name.localeCompare(b.society.name));
}
async function profileIdByHandle(sb: DB, handle: string) {
  const h = handle.trim().replace(/^@/, '').toLowerCase();
  const p = must(await sb.from('profiles').select('id').eq('handle', h).maybeSingle());
  if (!p) throw new Error(`No one has the handle @${h}.`);
  return p.id;
}
export async function addSocietyMember(sb: DB, societyId: string, handle: string, role = 'Member', isLead = false) {
  const userId = await profileIdByHandle(sb, handle);
  const { error } = await sb
    .from('society_members')
    .insert({ society_id: societyId, user_id: userId, role: role.trim() || 'Member', is_lead: isLead });
  if (error?.code === '23505') throw new Error('They are already a member.');
  if (error) throw new Error(error.code === '42501' ? 'Only the society’s leads can add members.' : error.message);
}
export async function updateSocietyMember(
  sb: DB,
  societyId: string,
  userId: string,
  patch: Partial<Pick<SocietyMember, 'role' | 'can_post' | 'is_lead'>>,
) {
  const rows = must(await sb.from('society_members').update(patch).eq('society_id', societyId).eq('user_id', userId).select('user_id'));
  if (!rows.length) throw new Error('Only the society’s leads can change this.');
}
/** Removes a member, or leaves when userId is your own. */
export async function removeSocietyMember(sb: DB, societyId: string, userId: string) {
  const rows = must(await sb.from('society_members').delete().eq('society_id', societyId).eq('user_id', userId).select('user_id'));
  if (!rows.length) throw new Error('Only the society’s leads can remove members.');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One of the student's drafts, for /new?draft=…; null for an unknown, someone else's or malformed id. */
export async function getDraft(sb: DB, userId: string, id: string) {
  if (!UUID.test(id)) return null;
  return must(await sb.from('drafts').select('*').eq('id', id).eq('user_id', userId).maybeSingle());
}

/**
 * Drops a draft once it has been published. Best effort on purpose: the post is already live, so a
 * failed cleanup must not turn into an error (the draft just stays in the list).
 */
export async function deleteDraft(sb: DB, userId: string, id: string) {
  await sb.from('drafts').delete().eq('id', id).eq('user_id', userId);
}

/** Every subject, for the composer's "attach to subject" picker. */
export async function getSubjectOptions(sb: DB) {
  return must(await sb.from('subjects').select('code,name,branch_code,semester').order('code'));
}

/** "2.4 MB" for a file size in bytes, as shown on a thread's attachment. */
export const fileSizeLabel = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

/** Points a just-published thread at the Library copy of its attached file. */
export async function setThreadAttachment(
  sb: DB,
  threadId: number,
  a: { name: string; bytes: number; subject: string; libraryItemId: number },
) {
  const attachment: Attachment = { name: a.name, size: fileSizeLabel(a.bytes), subject: a.subject, library_item_id: a.libraryItemId };
  must(
    await sb
      .from('threads')
      .update({ attachment: attachment as never })
      .eq('id', threadId),
  );
}

export async function saveDraft(
  sb: DB,
  d: { id?: string; userId: string; kind: string; boardId: string | null; title: string; body: string; payload?: Record<string, unknown> },
) {
  const row = {
    user_id: d.userId,
    kind: d.kind,
    board_id: d.boardId,
    title: d.title,
    body: d.body,
    payload: (d.payload ?? {}) as never,
    updated_at: new Date().toISOString(),
  };
  if (d.id) return must(await sb.from('drafts').update(row).eq('id', d.id).select('id').single()).id;
  return must(await sb.from('drafts').insert(row).select('id').single()).id;
}

export async function boardPicker(sb: DB) {
  const [boards, cats] = await Promise.all([
    sb.from('boards').select('*').is('link_screen', null).order('sort'),
    sb.from('board_categories').select('*').order('id'),
  ]);
  const all = must(boards);
  const byId = new Map(all.map((b) => [b.id, b]));
  const path = (b: BoardRow) => {
    const names: string[] = [];
    let cur: BoardRow | undefined = b;
    while (cur) {
      const name = cur.short_name ?? cur.name;
      // "COE · 3rd sem" already names its parent "COE": show "Academics › COE · 3rd sem", as in the design.
      if (!names[0]?.startsWith(`${name} ·`)) names.unshift(name);
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    return names;
  };
  const categories = must(cats);
  return all.map((b) => {
    const c = categories.find((x) => x.id === b.category_id)!;
    return { id: b.id, slug: b.slug, verified_only: b.verified_only, rules: b.rules, tone: c.tone as Tone, path: [c.name, ...path(b)] };
  });
}

// ── Wiki ──────────────────────────────────────────────────────────────────
export async function getWikiIndex(sb: DB) {
  const [cats, arts, editors] = await Promise.all([
    sb.from('wiki_categories').select('*').order('id'),
    sb
      .from('wiki_articles')
      .select('id,slug,title,category_id,editor_count,read_minutes,checked_at,cover_label,cover_path,views_week')
      .eq('status', 'published')
      .order('views_week', { ascending: false }),
    sb.rpc('wiki_editor_count'),
  ]);
  const articles = must(arts);
  return {
    categories: must(cats) as (Tables['wiki_categories']['Row'] & { tone: Tone })[],
    articles,
    mostRead: articles[0] ?? null,
    articleCount: articles.length,
    editorCount: Math.max(
      // Not must(): until the migration adding wiki_editor_count reaches a database, the page still
      // loads, counting from the guides alone.
      editors.error ? 0 : (editors.data ?? 0),
      articles.reduce((s, a) => s + a.editor_count, 0),
    ),
  };
}

/** With `pendingEdits`, also returns the viewer's edits still awaiting review, in the same round as the rest. */
export async function getArticle(sb: DB, slug: string, userId: string | null, opts: { pendingEdits?: boolean } = {}) {
  const a = must(
    await sb
      .from('wiki_articles')
      .select(
        `*,starter:profiles!wiki_articles_started_by_fkey(${PERSON}),checker:profiles!wiki_articles_checked_by_fkey(${PERSON}),board:boards(slug,name)`,
      )
      .eq('slug', slug)
      .maybeSingle(),
  );
  if (!a) return null;
  const [revs, more, talk, fb, pending] = await Promise.all([
    sb
      .from('wiki_revisions')
      .select(`id,summary,delta_words,created_at,editor:profiles!wiki_revisions_editor_id_fkey(${PERSON})`)
      .eq('article_id', a.id)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(20),
    sb
      .from('wiki_articles')
      .select('slug,title')
      .eq('status', 'published')
      .neq('id', a.id)
      .order('views_week', { ascending: false })
      .limit(4),
    sb
      .from('wiki_talk')
      .select(`id,body,created_at,author:profiles!wiki_talk_author_id_fkey(${PERSON})`)
      .eq('article_id', a.id)
      .order('created_at', { ascending: false })
      .limit(20),
    userId ? sb.from('wiki_feedback').select('useful').eq('article_id', a.id).eq('user_id', userId).maybeSingle() : null,
    userId && opts.pendingEdits ? myPendingEdits(sb, a.id, userId) : [],
  ]);
  type Rev = { id: number; summary: string; delta_words: number | null; created_at: string; editor: PersonLite };
  const revisions = (must(revs) as unknown as Rev[]).map((r) => withAuthor(r, 'editor'));
  const editors: PersonLite[] = [];
  for (const r of [...revisions].reverse()) if (!editors.some((e) => e.id === r.editor.id)) editors.push(r.editor);
  const starter = (a as unknown as { starter: PersonLite | null }).starter;
  if (starter && !editors.some((e) => e.id === starter.id)) editors.unshift(starter);
  return {
    article: a as typeof a & { starter: PersonLite | null; checker: PersonLite | null; board: { slug: string; name: string } | null },
    revisions,
    editors,
    more: must(more),
    talk: (must(talk) as unknown as { id: number; body: string; created_at: string; author: PersonLite }[]).map((t) => withAuthor(t)),
    myFeedback: fb?.data?.useful ?? null,
    pendingEdits: pending,
  };
}

export async function setWikiFeedback(sb: DB, articleId: number, userId: string, useful: boolean | null) {
  if (useful === null) must(await sb.from('wiki_feedback').delete().eq('article_id', articleId).eq('user_id', userId));
  else must(await sb.from('wiki_feedback').upsert({ article_id: articleId, user_id: userId, useful }));
}

/** Edits wait for a moderator unless you are one. Returns true if it went live immediately. */
export async function suggestWikiEdit(sb: DB, i: { articleId: number; userId: string; summary: string; body: string; oldBody: string }) {
  const mod = await isModerator(sb);
  const delta = i.body.split(/\s+/).filter(Boolean).length - i.oldBody.split(/\s+/).filter(Boolean).length;
  must(
    await sb.from('wiki_revisions').insert({
      article_id: i.articleId,
      editor_id: i.userId,
      summary: i.summary,
      body: i.body,
      delta_words: delta,
      status: mod ? 'published' : 'suggested',
    }),
  );
  return mod;
}

// ── Moderation ────────────────────────────────────────────────────────────
export interface PendingRevision {
  id: number;
  summary: string;
  delta_words: number | null;
  body: string | null;
  created_at: string;
  editor: PersonLite;
  article: { id: number; slug: string; title: string; body: string; status: string };
}
export interface PendingArticle {
  id: number;
  slug: string;
  title: string;
  dek: string | null;
  body: string;
  created_at: string;
  starter: PersonLite | null;
}

export async function getModQueue(sb: DB) {
  const [revs, arts] = await Promise.all([
    sb
      .from('wiki_revisions')
      .select(
        `id,summary,delta_words,body,created_at,editor:profiles!wiki_revisions_editor_id_fkey(${PERSON}),article:wiki_articles!inner(id,slug,title,body,status)`,
      )
      .eq('status', 'suggested')
      .eq('article.status', 'published')
      .order('created_at'),
    sb
      .from('wiki_articles')
      .select(`id,slug,title,dek,body,created_at,starter:profiles!wiki_articles_started_by_fkey(${PERSON})`)
      .eq('status', 'pending')
      .order('created_at'),
  ]);
  return {
    revisions: (must(revs) as unknown as PendingRevision[]).map((r) => withAuthor(r, 'editor')),
    articles: must(arts) as unknown as PendingArticle[],
  };
}
export async function reviewRevision(sb: DB, id: number, approve: boolean, note?: string) {
  must(await sb.rpc('review_wiki_revision', { p_revision: id, p_approve: approve, p_note: note }));
}
export async function reviewArticle(sb: DB, id: number, approve: boolean, note?: string) {
  must(await sb.rpc('review_wiki_article', { p_article: id, p_approve: approve, p_note: note }));
}
export async function myPendingEdits(sb: DB, articleId: number, userId: string) {
  return must(
    await sb
      .from('wiki_revisions')
      .select('id,summary,created_at,status')
      .eq('article_id', articleId)
      .eq('editor_id', userId)
      .eq('status', 'suggested'),
  );
}

// ── Notifications ─────────────────────────────────────────────────────────
export interface NotificationRow {
  id: number;
  kind: string;
  count: number;
  text: string;
  snippet: string | null;
  route: string;
  read_at: string | null;
  created_at: string;
  actor: PersonLite | null;
}
export async function getNotifications(sb: DB, limit = 40) {
  const rows = must(
    await sb
      .from('notifications')
      .select(`id,kind,count,text,snippet,route,read_at,created_at,actor:profiles!notifications_actor_id_fkey(${PERSON})`)
      .order('created_at', { ascending: false })
      .limit(limit),
  );
  return rows as unknown as NotificationRow[];
}
/** Throws when the count can't be read, so a badge keeps its last number rather than dropping to 0. */
export async function unreadNotificationCount(sb: DB) {
  const { count, error } = await sb.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
  if (error) throw new Error(dbErrorMessage(error));
  return count ?? 0;
}
export async function markNotificationsRead(sb: DB) {
  must(await sb.rpc('mark_notifications_read'));
}
export const NOTIFICATION_ICON: Record<string, string> = {
  mention: 'at',
  reply: 'chat-circle',
  comment: 'chats',
  upvote: 'arrow-fat-up',
  accepted: 'check-circle',
  team_request: 'users-three',
  wiki_review: 'shield-check',
  badge: 'medal',
};

// ── Images ────────────────────────────────────────────────────────────────
export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
const LIBRARY_FILE_MIMES: Record<string, string> = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};
export const LIBRARY_MIME_TYPES = [...new Set(Object.values(LIBRARY_FILE_MIMES))];
export const LIBRARY_FILE_ACCEPT = Object.keys(LIBRARY_FILE_MIMES)
  .map((ext) => `.${ext}`)
  .join(',');

/** Upload an image to the public media bucket; returns its URL for ![](…) markdown. */
export async function uploadImage(sb: DB, userId: string, file: Blob | ArrayBuffer, fileName: string, contentType: string) {
  contentType = contentType.trim().toLowerCase();
  if (!IMAGE_MIME_TYPES.includes(contentType)) throw new Error('Choose a PNG, JPEG, WebP, GIF or HEIC/HEIF image.');
  if ((file instanceof ArrayBuffer ? file.byteLength : file.size) > 10 * 1048576) throw new Error('Images can be up to 10 MB.');
  const ext = (fileName.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const up = await sb.storage.from('media').upload(path, file, { contentType, upsert: false });
  if (up.error) throw uploadError(up.error.message);
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
}

export async function postWikiTalk(sb: DB, articleId: number, userId: string, body: string) {
  must(await sb.from('wiki_talk').insert({ article_id: articleId, author_id: userId, body }));
}
/** Deletes a talk post: your own, or any as a moderator (RLS decides). */
export async function deleteWikiTalk(sb: DB, id: number) {
  const { data, error } = await sb.from('wiki_talk').delete().eq('id', id).select('id,body');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('You can only delete your own talk posts.');
  await removeUnusedMedia(
    sb,
    data.map((r) => r.body),
  );
}
/** What the moderation queue calls the reported thing: "Remove thread", "Remove comment"… */
export function reportedNoun(kind: OpenReport['kind']) {
  return kind === 'lounge' ? 'message' : kind === 'talk' ? 'comment' : kind;
}

// ── Library ───────────────────────────────────────────────────────────────
export async function getLibrary(sb: DB, branch: string, semester: number) {
  const [branches, subjects, top] = await Promise.all([
    sb.from('branches').select('*').order('sort'),
    sb.from('subjects').select('*').eq('branch_code', branch).eq('semester', semester).order('sort'),
    sb
      .from('library_items')
      .select(
        `id,title,kind,subject_code,downloads_week,downloads,uploader:profiles!library_items_uploader_id_fkey(handle),subject:subjects!inner(branch_code,semester)`,
      )
      .eq('subject.branch_code', branch)
      .eq('subject.semester', semester)
      .order('downloads_week', { ascending: false })
      .limit(3),
  ]);
  const subs = must(subjects);
  return {
    branches: must(branches),
    subjects: subs,
    top: must(top) as unknown as {
      id: number;
      title: string;
      kind: string;
      subject_code: string;
      downloads_week: number;
      downloads: number;
      uploader: { handle: string } | null;
    }[],
    totals: subs.reduce((t, s) => ({ notes: t.notes + s.notes_count, pyqs: t.pyqs + s.pyq_count, labs: t.labs + s.lab_count }), {
      notes: 0,
      pyqs: 0,
      labs: 0,
    }),
  };
}

export async function getSubject(sb: DB, code: string) {
  const subject = must(await sb.from('subjects').select('*').eq('code', code).maybeSingle());
  if (!subject) return null;
  const [items, threads, branch] = await Promise.all([
    sb
      .from('library_items')
      .select(`*,uploader:profiles!library_items_uploader_id_fkey(handle)`)
      .eq('subject_code', code)
      .order('downloads', { ascending: false }),
    sb
      .from('threads')
      .select(THREAD_SELECT)
      .or(`attachment->>subject.eq.${code},tags.cs.{${code}}`)
      .order('score', { ascending: false })
      .limit(10),
    sb.from('branches').select('*').eq('code', subject.branch_code).single(),
  ]);
  return {
    subject,
    branch: must(branch),
    items: must(items) as unknown as (LibraryItemRow & { uploader: { handle: string } | null })[],
    threads: (must(threads) as unknown as ThreadCard[]).map((t) => withAuthor(t)),
  };
}

export async function searchSubjects(sb: DB, q: string) {
  // Only characters subject codes and names use. The rest are wildcards in a LIKE pattern ("_", and
  // PostgREST's "*" for "%") or would break the or() filter (commas, brackets, quotes), so "_" matched
  // every subject.
  const s = q.replace(/[^\p{L}\p{N}\s&.+-]/gu, '').trim();
  if (!s) return [];
  return must(await sb.from('subjects').select('*').or(`code.ilike.%${s}%,name.ilike.%${s}%`).order('semester').limit(20));
}

/** Count a download and return a short-lived signed URL (null for demo rows without a file). */
export async function downloadItem(sb: DB, itemId: number): Promise<string | null> {
  const path = must(await sb.rpc('record_download', { p_item: itemId }));
  if (!path) return null;
  const { data } = await sb.storage.from('library').createSignedUrl(path, 600, { download: true });
  return data?.signedUrl ?? null;
}

export async function uploadLibraryItem(
  sb: DB,
  i: {
    userId: string;
    subjectCode: string;
    kind: 'notes' | 'pyq' | 'lab' | 'slides';
    title: string;
    file: Blob | ArrayBuffer;
    fileName: string;
    contentType: string;
    size: number;
  },
) {
  const ext = (i.fileName.split('.').pop() ?? 'bin').toLowerCase();
  let contentType = i.contentType.trim().toLowerCase();
  if (!contentType || contentType === 'application/octet-stream') contentType = LIBRARY_FILE_MIMES[ext] ?? '';
  if (contentType === 'application/x-zip-compressed') contentType = 'application/zip';
  if (!LIBRARY_MIME_TYPES.includes(contentType)) throw new Error('Choose a PDF, PPT/PPTX, DOC/DOCX, ZIP, PNG or JPEG file.');
  // The library bucket's own limit; checked here so a big file isn't sent only to be refused with a 413.
  if (Math.max(i.size, i.file instanceof ArrayBuffer ? i.file.byteLength : i.file.size) > 50 * 1048576)
    throw new Error('Files can be up to 50 MB.');
  const path = `${i.userId}/${i.subjectCode}/${Date.now()}-${i.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const up = await sb.storage.from('library').upload(path, i.file, { contentType, upsert: false });
  if (up.error) throw uploadError(up.error.message);
  const format =
    (
      { pdf: 'PDF', ppt: 'PPT', pptx: 'PPT', zip: 'ZIP', doc: 'DOC', docx: 'DOC', png: 'Image', jpg: 'Image', jpeg: 'Image' } as Record<
        string,
        string
      >
    )[ext] ?? ext.toUpperCase();
  const row = await sb
    .from('library_items')
    .insert({
      subject_code: i.subjectCode,
      kind: i.kind,
      title: i.title,
      format,
      size_bytes: i.size,
      storage_path: path,
      uploader_id: i.userId,
    })
    .select('id')
    .single();
  // Refused (a rate limit, a suspension): don't leave the file in storage with nothing pointing at it.
  if (row.error) await sb.storage.from('library').remove([path]);
  return must(row).id;
}

// ── Societies ─────────────────────────────────────────────────────────────
export interface SocietyPost {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  when_label: string;
  short_when: string | null;
  where_label: string | null;
  starts_at: string | null;
  rsvp_count: number;
  rsvp_word: string;
  apply_url: string | null;
  meta_note: string | null;
  featured: boolean;
  poster_label: string | null;
  poster_path: string | null;
  created_at: string;
  society: SocietyLite;
}

export async function getSocietyBoard(sb: DB, userId: string | null, kind?: string | null) {
  let q = sb
    .from('society_posts')
    .select(`*,society:societies(${SOCIETY})`)
    .order('featured', { ascending: false })
    .order('created_at', { ascending: false });
  if (kind) q = q.eq('kind', kind);
  const [posts, mine, count] = await Promise.all([
    q.limit(60),
    userId ? sb.from('rsvps').select('post_id').eq('user_id', userId) : null,
    sb.from('societies').select('id', { count: 'exact', head: true }).eq('verified', true),
  ]);
  return {
    posts: must(posts) as unknown as SocietyPost[],
    myRsvps: new Set((mine ? must(mine) : []).map((r) => r.post_id)),
    verifiedCount: count.count ?? 0,
  };
}

/** RSVPs or cancels: sets the state asked for, so a stale page or a second tap can't flip it the wrong way. */
export async function setRsvp(sb: DB, postId: number, going: boolean) {
  return must(await sb.rpc('set_rsvp', { p_post: postId, p_going: going }));
}

// ── Team Up ───────────────────────────────────────────────────────────────
export interface TeamCard {
  id: number;
  category: string;
  event_name: string;
  event_short: string | null;
  event_tone: 'accent' | 'accent2' | 'neutral';
  title: string;
  short_title: string | null;
  description: string | null;
  deadline_label: string | null;
  deadline_on: string | null;
  urgent: boolean;
  extra_members: number;
  owner_id: string;
  team_roles: { id: number; name: string; filled: boolean; sort: number }[];
  team_members: { user: PersonLite }[];
}
export interface TeamRequest {
  team_id: number;
  created_at: string;
  user: PersonLite & { skills: string[] };
}

export async function getTeams(sb: DB, userId: string | null) {
  const [teams, mine, deadlines, looking, incoming] = await Promise.all([
    sb
      .from('teams')
      .select(`*,team_roles(id,name,filled,sort),team_members(user:profiles(${PERSON}))`)
      .order('created_at', { ascending: false }),
    userId ? sb.from('team_requests').select('team_id,status').eq('user_id', userId) : null,
    sb.from('deadlines').select('*').gte('on_date', istDate()).order('on_date').limit(5),
    sb
      .from('profiles')
      .select(`${PERSON},skills,semester`)
      .eq('open_to_teams', true)
      .neq('id', userId ?? '00000000-0000-0000-0000-000000000000')
      .order('created_at', { ascending: false })
      .limit(6),
    userId
      ? sb
          .from('team_requests')
          .select(`team_id,created_at,user:profiles!team_requests_user_id_fkey(${PERSON},skills),team:teams!inner(owner_id)`)
          .eq('team.owner_id', userId)
          .eq('status', 'pending')
          .order('created_at')
      : null,
  ]);
  const requests = new Map<number, TeamRequest[]>();
  for (const r of (incoming ? must(incoming) : []) as unknown as TeamRequest[]) {
    requests.set(r.team_id, [...(requests.get(r.team_id) ?? []), { team_id: r.team_id, created_at: r.created_at, user: r.user }]);
  }
  const myRows = mine ? must(mine) : [];
  const list = (must(teams) as unknown as TeamCard[]).map((t) => ({ ...t, team_roles: [...t.team_roles].sort((a, b) => a.sort - b.sort) }));
  const counts = list.reduce<Record<string, number>>((c, t) => ({ ...c, [t.category]: (c[t.category] ?? 0) + 1 }), {});
  return {
    teams: list,
    counts,
    /** Teams you have a pending request with. */
    myRequests: new Set(myRows.filter((r) => r.status === 'pending').map((r) => r.team_id)),
    /** Every request you've sent, by team: pending, accepted or declined. */
    myRequestStatus: new Map(myRows.map((r) => [r.team_id, r.status as 'pending' | 'accepted' | 'declined'])),
    /** Pending requests to teams you own. */
    requests,
    deadlines: must(deadlines),
    looking: must(looking) as unknown as (PersonLite & { skills: string[] })[],
  };
}

export function matchesSkills(team: TeamCard, skills: string[]) {
  const s = skills.map((x) => x.toLowerCase());
  return team.team_roles.some((r) => !r.filled && s.some((k) => r.name.toLowerCase().includes(k) || k.includes(r.name.toLowerCase())));
}

/** Sends or withdraws a request to join a team (refused once the owner has answered it). */
export async function setTeamRequest(sb: DB, teamId: number, requested: boolean) {
  return must(await sb.rpc('set_team_request', { p_team: teamId, p_requested: requested }));
}
/** Team owners accept (optionally filling an open role) or decline a request. */
export async function reviewTeamRequest(sb: DB, i: { teamId: number; userId: string; accept: boolean; roleId?: number | null }) {
  must(await sb.rpc('review_team_request', { p_team: i.teamId, p_user: i.userId, p_accept: i.accept, p_role: i.roleId ?? undefined }));
}

// ── Kahan chalein? ────────────────────────────────────────────────────────
export async function getPlaces(sb: DB, userId: string | null) {
  const [places, mine] = await Promise.all([
    sb.from('places').select('*').order('sort'),
    userId ? sb.from('place_hearts').select('place_id').eq('user_id', userId) : null,
  ]);
  const all = must(places);
  const today = istDate();
  return {
    canteen: all.filter((p) => p.category === 'canteen').sort((a, b) => b.hearts - a.hearts),
    nearby: all.filter((p) => p.category === 'nearby'),
    delhi: all
      .filter((p) => p.category === 'delhi' && (!p.event_on || p.event_on >= today))
      .sort((a, b) => (a.event_on ?? '').localeCompare(b.event_on ?? '')),
    chill: all.filter((p) => p.category === 'chill'),
    myHearts: new Set((mine ? must(mine) : []).map((r) => r.place_id)),
  };
}

/** Hearts a place or takes the heart back. */
export async function setHeart(sb: DB, placeId: number, hearted: boolean) {
  return must(await sb.rpc('set_heart', { p_place: placeId, p_hearted: hearted }));
}

export async function recommendPlace(
  sb: DB,
  i: {
    userId: string;
    category: string;
    name: string;
    whereLabel: string;
    priceLabel: string;
    distanceKm?: number | null;
    imagePath?: string | null;
  },
) {
  must(
    await sb.from('places').insert({
      author_id: i.userId,
      category: i.category,
      name: i.name,
      where_label: i.whereLabel,
      price_label: i.priceLabel,
      distance_km: i.distanceKm ?? null,
      image_path: i.imagePath ?? null,
      sort: 50,
    }),
  );
}
/** Deletes a place: your own, or any as a moderator (RLS decides). */
export async function deletePlace(sb: DB, id: number) {
  const { data, error } = await sb.from('places').delete().eq('id', id).select('id,image_path');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('You can only delete places you added.');
  await removeUnusedMedia(
    sb,
    data.map((r) => r.image_path),
  );
}

// ── Profile ───────────────────────────────────────────────────────────────
export async function getProfile(sb: DB, handle: string) {
  const p = must(await sb.from('profiles').select('*').eq('handle', handle).maybeSingle());
  if (!p) return null;
  const [breakdown, week, acts, socs, badges, threads, replies, uploads] = await Promise.all([
    sb.rpc('karma_breakdown', { p_user: p.id }),
    sb.rpc('karma_this_week', { p_user: p.id }),
    sb.from('activities').select('*').eq('user_id', p.id).order('created_at', { ascending: false }).limit(30),
    sb.from('society_members').select(`role,society:societies(${SOCIETY})`).eq('user_id', p.id),
    sb.from('badges').select('*').eq('user_id', p.id).order('created_at'),
    sb.from('threads').select(THREAD_SELECT).eq('author_id', p.id).order('created_at', { ascending: false }).limit(30),
    sb
      .from('replies')
      .select('id,body,score,created_at,thread:threads!replies_thread_id_fkey(id,title)')
      .eq('author_id', p.id)
      .order('created_at', { ascending: false })
      .limit(30),
    sb
      .from('library_items')
      .select('id,title,kind,subject_code,downloads,created_at')
      .eq('uploader_id', p.id)
      .order('created_at', { ascending: false })
      .limit(30),
  ]);
  return {
    profile: p,
    karmaBreakdown: (must(breakdown) ?? []).map((r) => ({ bucket: r.bucket, amount: Number(r.amount) })),
    karmaWeek: Number(must(week) ?? 0),
    activities: must(acts),
    societies: must(socs) as unknown as { role: string; society: SocietyLite }[],
    badges: must(badges),
    threads: (must(threads) as unknown as ThreadCard[]).map((t) => withAuthor(t)),
    replies: must(replies) as unknown as {
      id: number;
      body: string;
      score: number;
      created_at: string;
      thread: { id: number; title: string };
    }[],
    uploads: must(uploads),
  };
}

export async function getSaved(sb: DB, userId: string) {
  const rows = must(
    await sb
      .from('saves')
      .select(`thread:threads(${THREAD_SELECT})`)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
  );
  return (rows as unknown as { thread: ThreadCard }[])
    .map((r) => r.thread)
    .filter(Boolean)
    .map((t) => withAuthor(t));
}
export async function getDrafts(sb: DB) {
  return must(await sb.from('drafts').select('*').order('updated_at', { ascending: false }));
}

// ── Lounge ────────────────────────────────────────────────────────────────
/**
 * The room to show for a requested one. A link can name a room that's gone or never existed (an old
 * notification, a hand-typed ?room=): that opens the first room instead of an empty one where sending
 * fails. Until the rooms have loaded, the requested room is trusted.
 */
export function openRoom(rooms: { slug: string }[] | null | undefined, wanted: string | null | undefined): string {
  const pick = wanted || 'global';
  if (!rooms?.length || rooms.some((r) => r.slug === pick)) return pick;
  return rooms[0].slug;
}
export interface LoungeMessage {
  id: number;
  room_slug: string;
  body: string;
  created_at: string;
  promoted_thread_id: number | null;
  edited_at?: string | null;
  author: PersonLite;
  society: SocietyLite | null;
  promoted?: { id: number; reply_count: number; board: { name: string } } | null;
  pending?: boolean;
}
export const LOUNGE_SELECT = `id,room_slug,body,created_at,edited_at,promoted_thread_id,author:profiles!lounge_messages_author_id_fkey(${PERSON}),society:societies(${SOCIETY}),promoted:threads!lounge_messages_promoted_thread_id_fkey(id,reply_count,board:boards(name))`;

export async function getLoungeRooms(sb: DB) {
  return must(await sb.from('lounge_rooms').select('*').order('sort'));
}
/** Latest messages in a room, oldest first. Pass `before` (a created_at) to page back in time. */
/**
 * A room's messages, newest `limit`, oldest first. `before` (the oldest message on screen) pages back.
 * Ordered by time then id, and paged from both: with time alone, messages sharing the oldest one's
 * timestamp (a burst, or rows written by one statement) fell between two pages and were never shown.
 */
export async function getLoungeMessages(sb: DB, room: string, limit = 60, before?: { created_at: string; id: number }) {
  let q = sb.from('lounge_messages').select(LOUNGE_SELECT).eq('room_slug', room);
  if (before) {
    const at = JSON.stringify(before.created_at); // quoted: a timestamp holds ":" and "+"
    q = q.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${Math.trunc(before.id)})`);
  }
  const rows = must(await q.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit));
  return (rows as unknown as LoungeMessage[]).map((m) => withAuthor(m)).reverse();
}
/**
 * Merges a fresh copy of a room's latest page (getLoungeMessages) into the messages on screen, after
 * the live connection (re)joins: anything sent, edited or deleted while it was down is caught up.
 * Older pages loaded by scrolling up are kept unless the fresh page doesn't reach back to them (more
 * than a page was missed); then the list restarts from the fresh page. Unsent messages stay
 * at the end until the fresh page has them.
 */
export function mergeLatestLounge(current: LoungeMessage[], latest: LoungeMessage[], limit = 60): LoungeMessage[] {
  const sent = current.filter((m) => !m.pending);
  // An unsent message is done once a message new to the screen has its author and text.
  const arrived = latest.filter((l) => !sent.some((m) => m.id === l.id));
  const unsent = current.filter((m) => m.pending && !arrived.some((l) => l.body === m.body && l.author.id === m.author.id));
  if (!latest.length) return unsent;
  const oldest = latest[0].created_at;
  const older = sent.filter((m) => m.created_at < oldest);
  // A full fresh page that shares nothing with what's shown may have left a gap behind it.
  const gap = latest.length >= limit && older.length > 0 && !sent.some((m) => latest.some((l) => l.id === m.id));
  return gap ? [...latest, ...unsent] : [...older, ...latest, ...unsent];
}
export async function getLoungeMessage(sb: DB, id: number) {
  return withAuthor(must(await sb.from('lounge_messages').select(LOUNGE_SELECT).eq('id', id).single()) as unknown as LoungeMessage);
}
export async function sendLoungeMessage(sb: DB, room: string, userId: string, body: string) {
  return must(await sb.from('lounge_messages').insert({ room_slug: room, author_id: userId, body: body.trim() }).select('id').single()).id;
}
export async function editLoungeMessage(sb: DB, id: number, body: string) {
  const before = await sb.from('lounge_messages').select('body').eq('id', id).maybeSingle();
  must(await sb.from('lounge_messages').update({ body: body.trim() }).eq('id', id).select('id').single());
  await removeUnusedMedia(sb, [before.data?.body]);
}
/** Turns your own Lounge message into a thread in a board. Returns the new thread's id. */
export async function promoteLoungeMessage(sb: DB, messageId: number, boardId: string, title: string) {
  return must(await sb.rpc('promote_lounge_message', { p_message: messageId, p_board: boardId, p_title: title.trim() })) as number;
}
/** A short default title from a message body. */
export function titleFromMessage(body: string) {
  const s = body.replace(/\s+/g, ' ').trim();
  return s.length > 80 ? s.slice(0, 79).replace(/\s+\S*$/, '') + '…' : s;
}
export async function deleteLoungeMessage(sb: DB, id: number) {
  const rows = must(await sb.from('lounge_messages').delete().eq('id', id).select('body'));
  await removeUnusedMedia(
    sb,
    rows.map((r) => r.body),
  );
}
export async function unreadCounts(sb: DB, since: Record<string, string>) {
  const out: Record<string, number> = {};
  await Promise.all(
    Object.entries(since).map(async ([room, iso]) => {
      const { count } = await sb
        .from('lounge_messages')
        .select('id', { count: 'exact', head: true })
        .eq('room_slug', room)
        .gt('created_at', iso);
      out[room] = count ?? 0;
    }),
  );
  return out;
}

// ── Search ────────────────────────────────────────────────────────────────
export async function search(sb: DB, q: string, kind: SearchKind | null) {
  const [docs, total] = await Promise.all([
    sb.rpc('search', { q, p_kind: kind ?? undefined, p_limit: 120 }),
    sb.rpc('search_total', { p_kind: kind ?? undefined }),
  ]);
  const ranked = rank(must(docs) as SearchDoc[], q);
  return { results: ranked, total: Number(must(total) ?? 0) };
}

// ── Suspensions (#64): moderators stop a member writing; the table is the log ──
export interface Suspension {
  id: number;
  reason: string;
  ends_at: string | null;
  created_at: string;
  lifted_at: string | null;
  /** null once the member deleted their account; the suspension is kept and applies again if they sign up (#132). */
  user: PersonLite | null;
  former_handle: string | null;
  by: PersonLite | null;
  lifter: PersonLite | null;
}
export const SUSPENSION_DAYS: [number | null, string][] = [
  [1, '1 day'],
  [7, '7 days'],
  [30, '30 days'],
  [null, 'Indefinitely'],
];
export const suspensionActive = (s: { lifted_at: string | null; ends_at: string | null }, now = Date.now()) =>
  !s.lifted_at && (!s.ends_at || new Date(s.ends_at).getTime() > now);
/** My current suspension, if any (members can read their own). */
export async function getMySuspension(sb: DB, userId: string) {
  const rows = must(
    await sb
      .from('suspensions')
      .select('reason,ends_at,lifted_at')
      .eq('user_id', userId)
      .is('lifted_at', null)
      .order('created_at', { ascending: false }),
  );
  return rows.find((s) => suspensionActive(s)) ?? null;
}
/** Recent suspensions, newest first (moderators). */
export async function getSuspensions(sb: DB, limit = 50) {
  const rows = must(
    await sb
      .from('suspensions')
      .select(
        `id,reason,ends_at,created_at,lifted_at,former_handle,user:profiles!suspensions_user_id_fkey(${PERSON}),` +
          `by:profiles!suspensions_created_by_fkey(${PERSON}),lifter:profiles!suspensions_lifted_by_fkey(${PERSON})`,
      )
      .order('created_at', { ascending: false })
      .limit(limit),
  );
  return rows as unknown as Suspension[];
}
/** Who a suspension is for: "@handle", or "@handle (account deleted)" while it waits for them to sign up again. */
export const suspendedWho = (s: Pick<Suspension, 'user' | 'former_handle'>) =>
  s.user ? atHandle(s.user) : s.former_handle ? `@${s.former_handle} (account deleted)` : DELETED_PERSON.handle;
export async function suspendMember(sb: DB, handle: string, reason: string, days: number | null) {
  if (reason.trim().length < 3) throw new Error('Give a reason the member will see.');
  must(await sb.rpc('suspend_member', { p_handle: handle, p_reason: reason, p_days: days ?? undefined }));
}
export async function liftSuspension(sb: DB, id: number) {
  must(await sb.rpc('lift_suspension', { p_id: id }));
}

// ── Campus admin (moderators; Lounge rooms admin-only) ────────────────────
// Each item is a form: string values keyed by field, so web and mobile render the same editor.
export type CampusKind = 'event' | 'exam' | 'deadline' | 'society' | 'room';
export interface CampusField {
  key: string;
  label: string;
  type: 'text' | 'datetime' | 'date' | 'number' | 'bool';
  hint?: string;
}
export interface CampusItem {
  id: string;
  values: Record<string, string>;
}
export const CAMPUS_SECTIONS: Record<CampusKind, { title: string; fields: CampusField[] }> = {
  event: {
    title: 'Today at DTU',
    fields: [
      { key: 'starts_at', label: 'Starts (IST)', type: 'datetime', hint: '2026-11-24 14:30' },
      { key: 'ends_at', label: 'Ends (IST, optional)', type: 'datetime', hint: '2026-11-24 16:00' },
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'short_title', label: 'Short title', type: 'text' },
      { key: 'sub', label: 'Sub line', type: 'text' },
      { key: 'thread_id', label: 'Linked thread id', type: 'number' },
      { key: 'society_post_id', label: 'Linked society post id', type: 'number' },
    ],
  },
  exam: {
    title: 'Exam countdown',
    fields: [
      { key: 'branch_code', label: 'Branch code (blank = everyone)', type: 'text', hint: 'COE' },
      { key: 'semester', label: 'Semester (blank = all)', type: 'number' },
      { key: 'label', label: 'Label', type: 'text', hint: 'End-sems' },
      { key: 'starts_on', label: 'Starts on', type: 'date', hint: '2026-12-01' },
    ],
  },
  deadline: {
    title: 'Team Up deadlines',
    fields: [
      { key: 'on_date', label: 'Date', type: 'date', hint: '2026-12-01' },
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'sub', label: 'Sub line', type: 'text' },
      { key: 'highlight', label: 'Highlight', type: 'bool' },
    ],
  },
  society: {
    title: 'Societies',
    fields: [
      { key: 'slug', label: 'Slug (fixed once created)', type: 'text', hint: 'gdsc' },
      { key: 'name', label: 'Name', type: 'text', hint: 'GDSC DTU' },
      { key: 'short_name', label: 'Short name', type: 'text' },
      { key: 'description', label: 'Description', type: 'text' },
      { key: 'tint', label: 'Tint (accent, accent2 or neutral)', type: 'text', hint: 'accent' },
      { key: 'verified', label: 'Verified', type: 'bool' },
      { key: 'lead', label: 'Add a lead (handle)', type: 'text', hint: 'aarav.k' },
    ],
  },
  room: {
    title: 'Lounge rooms',
    fields: [
      { key: 'slug', label: 'Slug (fixed once created)', type: 'text', hint: 'hostel' },
      { key: 'label', label: 'Label', type: 'text', hint: '#hostel' },
      { key: 'short_label', label: 'Short label', type: 'text' },
      { key: 'sort', label: 'Order (lowest first)', type: 'number' },
      { key: 'pinned_text', label: 'Pinned text', type: 'text' },
      { key: 'pinned_thread_id', label: 'Pinned thread id', type: 'number' },
    ],
  },
};

const str = (v: unknown) => (v == null ? '' : String(v));
const text = (v: string) => v.trim() || null;
function num(v: string, label: string): number | null {
  if (!v.trim()) return null;
  const x = Number(v);
  if (!Number.isInteger(x)) throw new Error(`${label} must be a whole number.`);
  return x;
}
function need(v: string, label: string) {
  if (!v.trim()) throw new Error(`${label} is required.`);
  return v.trim();
}
function date(v: string, label: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) throw new Error(`${label} must look like 2026-12-01.`);
  return v.trim();
}
function when(v: string, label: string) {
  const iso = fromIstInput(v);
  if (!iso) throw new Error(`${label} must look like 2026-11-24 14:30.`);
  return iso;
}

/** Everything the campus editor lists. Events from the last week onward; the other lists in full. */
export async function getCampusAdmin(sb: DB): Promise<Record<CampusKind, CampusItem[]>> {
  const since = new Date(Date.now() - 7 * 86400e3).toISOString();
  const [events, exams, deadlines, societies, rooms] = await Promise.all([
    sb.from('campus_events').select('*').gte('starts_at', since).order('starts_at'),
    sb.from('exam_windows').select('*').order('starts_on'),
    sb.from('deadlines').select('*').order('on_date'),
    sb.from('societies').select('*').order('name'),
    sb.from('lounge_rooms').select('*').order('sort'),
  ]);
  const item = (id: unknown, row: Record<string, unknown>, fields: CampusField[]): CampusItem => ({
    id: String(id),
    values: Object.fromEntries(fields.map((f) => [f.key, str(row[f.key])])),
  });
  const f = CAMPUS_SECTIONS;
  return {
    event: must(events).map((r) =>
      item(r.id, { ...r, starts_at: istInput(r.starts_at), ends_at: r.ends_at ? istInput(r.ends_at) : '' }, f.event.fields),
    ),
    exam: must(exams).map((r) => item(r.id, r, f.exam.fields)),
    deadline: must(deadlines).map((r) => item(r.id, { ...r, highlight: r.highlight ? 'true' : '' }, f.deadline.fields)),
    society: must(societies).map((r) => item(r.id, { ...r, verified: r.verified ? 'true' : '' }, f.society.fields)),
    room: must(rooms).map((r) => item(r.slug, r, f.room.fields)),
  };
}

function campusFailure(error: { code?: string; message: string }): never {
  if (error.code === '23503') throw new Error('That branch, thread or society post does not exist.');
  if (error.code === '23505') throw new Error('That already exists.');
  if (error.code === '42501') throw new Error('Only moderators can change this.');
  throw new Error(error.message);
}

/** Creates (id null) or updates one item. New rows are never demo content. */
export async function saveCampusItem(sb: DB, kind: CampusKind, id: string | null, v: Record<string, string>) {
  const q = (name: string) => v[name] ?? '';
  let res;
  if (kind === 'event') {
    const row = {
      starts_at: when(q('starts_at'), 'Start time'),
      ends_at: q('ends_at').trim() ? when(q('ends_at'), 'End time') : null,
      title: need(q('title'), 'Title'),
      short_title: text(q('short_title')),
      sub: text(q('sub')),
      thread_id: num(q('thread_id'), 'Thread id'),
      society_post_id: num(q('society_post_id'), 'Society post id'),
    };
    if (row.ends_at && row.ends_at <= row.starts_at) throw new Error('The end time must be after the start.');
    res = id
      ? await sb.from('campus_events').update(row).eq('id', Number(id)).select('id')
      : await sb.from('campus_events').insert(row).select('id');
  } else if (kind === 'exam') {
    const row = {
      branch_code: text(q('branch_code'))?.toUpperCase() ?? null,
      semester: num(q('semester'), 'Semester'),
      label: need(q('label'), 'Label'),
      starts_on: date(q('starts_on'), 'Start date'),
    };
    res = id
      ? await sb.from('exam_windows').update(row).eq('id', Number(id)).select('id')
      : await sb.from('exam_windows').insert(row).select('id');
  } else if (kind === 'deadline') {
    const row = {
      on_date: date(q('on_date'), 'Date'),
      title: need(q('title'), 'Title'),
      sub: text(q('sub')),
      highlight: q('highlight') === 'true',
    };
    res = id
      ? await sb.from('deadlines').update(row).eq('id', Number(id)).select('id')
      : await sb.from('deadlines').insert(row).select('id');
  } else if (kind === 'society') {
    const tint = text(q('tint')) ?? 'accent';
    if (!['accent', 'accent2', 'neutral'].includes(tint)) throw new Error('Tint must be accent, accent2 or neutral.');
    const row = {
      name: need(q('name'), 'Name'),
      short_name: text(q('short_name')),
      description: text(q('description')),
      tint,
      verified: q('verified') === 'true',
    };
    if (!id && !q('lead').trim()) throw new Error('A new society needs its first lead.');
    const lead = q('lead').trim() ? await profileIdByHandle(sb, q('lead')) : null;
    if (id) res = await sb.from('societies').update(row).eq('id', id).select('id');
    else {
      const slug = need(q('slug'), 'Slug').toLowerCase();
      if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('The slug can only have lowercase letters, numbers and dashes.');
      res = await sb
        .from('societies')
        .insert({ ...row, slug })
        .select('id');
    }
    if (lead && res.data?.length) {
      const up = await sb.from('society_members').upsert({ society_id: res.data[0].id, user_id: lead, is_lead: true });
      if (up.error) campusFailure(up.error);
    }
  } else {
    const row = {
      label: need(q('label'), 'Label'),
      short_label: text(q('short_label')),
      sort: num(q('sort'), 'Order') ?? 0,
      pinned_text: text(q('pinned_text')),
      pinned_thread_id: num(q('pinned_thread_id'), 'Pinned thread id'),
    };
    if (id) res = await sb.from('lounge_rooms').update(row).eq('slug', id).select('slug');
    else {
      const slug = need(q('slug'), 'Slug').toLowerCase();
      if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('The slug can only have lowercase letters, numbers and dashes.');
      res = await sb
        .from('lounge_rooms')
        .insert({ ...row, slug })
        .select('slug');
    }
  }
  if (res.error) campusFailure(res.error);
  if (!res.data?.length) throw new Error('Only moderators can change this.');
}

/** Deletes an event, exam window or deadline (rooms and societies are never deleted: it would wipe their chat or posts). */
export async function deleteCampusItem(sb: DB, kind: Exclude<CampusKind, 'room' | 'society'>, id: string) {
  const table = { event: 'campus_events', exam: 'exam_windows', deadline: 'deadlines' }[kind] as 'campus_events';
  const { data, error } = await sb.from(table).delete().eq('id', Number(id)).select('id');
  if (error) campusFailure(error);
  if (!data?.length) throw new Error('Only moderators can delete this.');
}

// ── Account deletion and export ───────────────────────────────────────────
/**
 * Deletes the signed-in student's account. Their posts stay, shown as "[deleted user]".
 * First removes their uploaded images that nothing on DTour uses any more (images in posts,
 * guides, places and society posts that stay are kept); delete_my_account refuses while any are left.
 */
export async function deleteMyAccount(sb: DB) {
  const unused = must(await sb.rpc('my_unused_media')) as unknown as string[];
  for (let i = 0; i < unused.length; i += 100) {
    const { error } = await sb.storage.from('media').remove(unused.slice(i, i + 100));
    if (error) throw new Error(`Could not remove your unused images: ${error.message}`);
  }
  must(await sb.rpc('delete_my_account'));
}
/** The signed-in student's profile, threads, replies, votes and suspensions, as JSON text ready to save. */
export async function exportMyData(sb: DB) {
  return JSON.stringify(must(await sb.rpc('export_my_data')), null, 2);
}
