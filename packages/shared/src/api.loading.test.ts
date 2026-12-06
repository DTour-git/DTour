// How the page loaders spread their queries over round trips: each extra round is a full
// server-to-database latency on every page view, so these pin the rounds down.
import { describe, expect, it, vi } from 'vitest';
import { getArticle, getBoard, getMe, pickExamCountdown, type DB } from './api';

/** Fake client: each request takes 5 ms; `log` records starts and ends, `filters` each table's eq() calls. */
function fakeDb(data: Record<string, unknown>) {
  const log: string[] = [];
  const filters: Record<string, [string, unknown][]> = {};
  const from = (t: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'neq', 'gte', 'in', 'is', 'or', 'order', 'limit', 'maybeSingle']) q[m] = () => q;
    q.eq = (col: string, v: unknown) => ((filters[t] ??= []).push([col, v]), q);
    q.then = (ok: (v: unknown) => unknown, err: (e: unknown) => unknown) => {
      log.push(`start ${t}`);
      return new Promise((r) => setTimeout(r, 5)).then(() => (log.push(`end ${t}`), { data: data[t] ?? null, error: null })).then(ok, err);
    };
    return q;
  };
  return { sb: { from } as unknown as DB, log, filters };
}
/** Requests started after the first one finished. */
const later = (log: string[]) => log.slice(log.findIndex((e) => e.startsWith('end'))).filter((e) => e.startsWith('start'));

describe('getBoard', () => {
  const data = {
    boards: [{ id: 'b1', slug: 'coe', category_id: 2, parent_id: null, sort: 0 }],
    board_categories: [{ id: 2, name: 'Padhai' }],
    threads: [],
    board_members: { board_id: 'b1' },
  };
  it('checks membership in the same round as the threads', async () => {
    const { sb, log, filters } = fakeDb(data);
    const d = await getBoard(sb, 'coe', 'new', 40, 'u1');
    expect(d?.joined).toBe(true);
    expect(later(log)).toEqual(['start threads', 'start board_members']);
    expect(filters.board_members).toEqual([
      ['board_id', 'b1'],
      ['user_id', 'u1'],
    ]);
  });
  it('makes no membership request for a visitor', async () => {
    const { sb, log } = fakeDb(data);
    expect((await getBoard(sb, 'coe', 'new'))?.joined).toBe(false);
    expect(log).not.toContain('start board_members');
  });
});

describe('getArticle', () => {
  const data = {
    wiki_articles: { id: 7, slug: 'x', starter: null },
    wiki_revisions: [{ id: 1, summary: 'Fix dates', created_at: '2026-10-01', status: 'suggested' }],
    wiki_talk: [],
  };
  it('loads my pending edits in the same round as the revisions, when asked', async () => {
    const { sb, log, filters } = fakeDb(data);
    const d = await getArticle(sb, 'x', 'u1', { pendingEdits: true });
    expect(d?.pendingEdits).toEqual(data.wiki_revisions);
    expect(later(log).filter((e) => e === 'start wiki_revisions')).toHaveLength(2);
    expect(log.indexOf('start wiki_feedback')).toBeLessThan(log.indexOf('end wiki_revisions'));
    expect(filters.wiki_revisions).toContainEqual(['editor_id', 'u1']);
  });
  it('skips them otherwise', async () => {
    const { sb, log } = fakeDb(data);
    expect((await getArticle(sb, 'x', 'u1'))?.pendingEdits).toEqual([]);
    expect(log.filter((e) => e === 'start wiki_revisions')).toHaveLength(1);
  });
});

describe('getMe', () => {
  it('reads the JWT only when no session is passed', async () => {
    const getClaims = vi.fn(async () => ({ data: { claims: { sub: 'u1', email: 'a@dtu.ac.in' } } }));
    const { sb } = fakeDb({ profiles: { id: 'u1' } });
    Object.assign(sb, { auth: { getClaims } });
    expect(await getMe(sb)).toEqual({ userId: 'u1', email: 'a@dtu.ac.in', profile: { id: 'u1' } });
    expect(await getMe(sb, { userId: 'u1', email: null })).toEqual({ userId: 'u1', email: null, profile: { id: 'u1' } });
    expect(await getMe(sb, null)).toBeNull();
    expect(getClaims).toHaveBeenCalledTimes(1);
  });
});

describe('pickExamCountdown', () => {
  const w = (branch_code: string | null, semester: number | null, label: string) =>
    ({ id: label, branch_code, semester, label, starts_on: '2099-01-01' }) as unknown as Parameters<typeof pickExamCountdown>[0][number];
  const rows = [w(null, null, 'All'), w('COE', null, 'COE'), w('COE', 3, 'COE 3')];
  const me = (branch_code: string, semester: number) => ({ branch_code, semester }) as Parameters<typeof pickExamCountdown>[1];
  it('picks the most specific window for the viewer', () => {
    expect(pickExamCountdown(rows, me('COE', 3))?.label).toBe('COE 3');
    expect(pickExamCountdown(rows, me('COE', 5))?.label).toBe('COE');
    expect(pickExamCountdown(rows, me('ECE', 3))?.label).toBe('All');
    expect(pickExamCountdown(rows, null)).toMatchObject({ label: 'All', semester: null });
    expect(pickExamCountdown([], null)).toBeNull();
  });
});
