// Pure helpers and view-model mappers in api.ts, run against small fake clients (no database).
import { describe, expect, it, vi } from 'vitest';
import {
  createTeam,
  createThread,
  searchSubjects,
  openRoom,
  unreadNotificationCount,
  mediaPaths,
  dbErrorMessage,
  failedBecause,
  getSitemapEntries,
  threadBoardSlug,
  deleteDraft,
  fileSizeLabel,
  getDraft,
  setThreadAttachment,
  suggestWikiEdit,
  acceptedByName,
  DELETED_PERSON,
  IMAGE_MIME_TYPES,
  LIBRARY_FILE_ACCEPT,
  LIBRARY_MIME_TYPES,
  SUSPENSION_DAYS,
  atHandle,
  hotness,
  listThreads,
  saveCampusItem,
  suspendedWho,
  suspensionActive,
  uploadImage,
} from './api';

type DB = Parameters<typeof listThreads>[0];

describe('suspensionActive', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  it('is active until the end time, then not', () => {
    expect(suspensionActive({ lifted_at: null, ends_at: '2026-12-01T12:00:00.001Z' }, now)).toBe(true);
    expect(suspensionActive({ lifted_at: null, ends_at: '2026-12-01T12:00:00Z' }, now)).toBe(false);
    expect(suspensionActive({ lifted_at: null, ends_at: '2026-11-30T12:00:00Z' }, now)).toBe(false);
  });
  it('an indefinite suspension stays active; a lifted one never is', () => {
    expect(suspensionActive({ lifted_at: null, ends_at: null }, now)).toBe(true);
    expect(suspensionActive({ lifted_at: '2026-11-01T00:00:00Z', ends_at: null }, now)).toBe(false);
    expect(suspensionActive({ lifted_at: '2026-11-01T00:00:00Z', ends_at: '2027-01-01T00:00:00Z' }, now)).toBe(false);
  });
  it('the moderator choices are 1, 7, 30 days or indefinitely', () => {
    expect(SUSPENSION_DAYS.map(([d]) => d)).toEqual([1, 7, 30, null]);
  });
});

describe('suspendedWho', () => {
  const person = { ...DELETED_PERSON, id: 'u1', handle: 'aarav.k' };
  it('names a current member with @', () => {
    expect(suspendedWho({ user: person, former_handle: null })).toBe('@aarav.k');
    expect(suspendedWho({ user: person, former_handle: 'old' })).toBe('@aarav.k');
  });
  it('names a deleted account by its former handle', () => {
    expect(suspendedWho({ user: null, former_handle: 'gone.now' })).toBe('@gone.now (account deleted)');
  });
  it('falls back to the deleted-user placeholder with no @', () => {
    expect(suspendedWho({ user: null, former_handle: null })).toBe('[deleted user]');
    expect(suspendedWho({ user: null, former_handle: '' })).toBe('[deleted user]');
    expect(atHandle(DELETED_PERSON)).toBe('[deleted user]');
  });
});

describe('hotness', () => {
  it('is zero for a thread with no votes or replies, and negative for a downvoted one', () => {
    const created_at = new Date().toISOString();
    expect(hotness({ score: 0, reply_count: 0, created_at })).toBe(0);
    expect(hotness({ score: -3, reply_count: 0, created_at })).toBeLessThan(0);
  });
  it('counts a reply as half a vote', () => {
    // hotness() reads the clock on every call, so freeze it: on a slow runner the two calls below
    // could otherwise land microseconds apart and differ in the 9th decimal.
    vi.useFakeTimers({ now: new Date('2026-12-08T12:00:00Z') });
    try {
      const created_at = new Date(Date.now() - 5 * 3600e3).toISOString();
      expect(hotness({ score: 0, reply_count: 2, created_at })).toBe(hotness({ score: 1, reply_count: 0, created_at }));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('listThreads view model', () => {
  // A chainable fake query: every filter returns itself, awaiting it gives `rows`.
  const fake = (rows: unknown[]) => {
    const calls: [string, unknown[]][] = [];
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'neq', 'eq', 'in', 'or', 'gte', 'order', 'limit']) {
      q[m] = (...args: unknown[]) => (calls.push([m, args]), q);
    }
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok);
    return { sb: { from: () => q } as unknown as DB, calls };
  };
  const row = (id: number, extra: Record<string, unknown> = {}) => ({
    id,
    kind: 'discussion',
    score: 0,
    reply_count: 0,
    created_at: new Date().toISOString(),
    author: { handle: 'a' },
    poll_options: [],
    ...extra,
  });

  it("gives a poll its leading option's rounded share, and none when nobody has voted", async () => {
    const { sb } = fake([
      row(1, { kind: 'poll', poll_options: [{ votes: 1 }, { votes: 2 }] }),
      row(2, { kind: 'poll', poll_options: [{ votes: 0 }, { votes: 0 }] }),
      row(3, { kind: 'poll', poll_options: [] }),
      row(4, { kind: 'poll', poll_options: [{ votes: 5 }, { votes: 5 }] }),
      row(5, { kind: 'poll', poll_options: undefined }),
    ]);
    const out = await listThreads(sb, { tab: 'new' });
    expect(out.map((t) => [t.id, t.poll_pct])).toEqual([
      [1, 67],
      [2, null],
      [3, null],
      [4, 50],
      [5, null],
    ]);
  });

  it('drops the embedded poll_options from every row, and leaves non-polls without a share', async () => {
    const { sb } = fake([row(1)]);
    const [t] = await listThreads(sb, { tab: 'new' });
    expect(t).not.toHaveProperty('poll_options');
    expect(t).not.toHaveProperty('poll_pct');
  });

  it('shows a deleted author as [deleted user]', async () => {
    const { sb } = fake([row(1, { author: null })]);
    const [t] = await listThreads(sb, { tab: 'new' });
    expect(t.author).toEqual(DELETED_PERSON);
  });

  it('hot asks for at least 40 rows and keeps the hottest `limit`', async () => {
    const old = new Date(Date.now() - 48 * 3600e3).toISOString();
    const { sb, calls } = fake([row(1, { score: 10, created_at: old }), row(2, { score: 10 }), row(3, { score: 1 })]);
    const out = await listThreads(sb, { limit: 2 });
    expect(calls.find(([m]) => m === 'limit')?.[1]).toEqual([40]);
    expect(out.map((t) => t.id)).toEqual([2, 3]);
  });

  it('an empty feed is an empty list', async () => {
    expect(await listThreads(fake([]).sb, { tab: 'top' })).toEqual([]);
  });

  it('hot also considers the newest threads, not only the best-scoring ones', async () => {
    // The by-score query returns 40 old, well-voted threads; the newest query returns a fresh one.
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    const best = Array.from({ length: 40 }, (_, i) => row(100 + i, { score: 20, created_at: weekAgo }));
    const fresh = row(1, { score: 3, reply_count: 2 });
    const queries = [fake(best), fake([fresh, best[0]])];
    let n = 0;
    const sb = { from: () => (queries[n++].sb as unknown as { from: () => unknown }).from() } as unknown as DB;
    const out = await listThreads(sb, { limit: 5 });
    expect(n).toBe(2);
    expect(queries[1].calls.filter(([m]) => m === 'order')[0][1][0]).toBe('created_at');
    expect(out[0].id).toBe(1); // hotter than a week-old thread with more votes
    expect(new Set(out.map((t) => t.id)).size).toBe(out.length); // a thread in both lists shows once
  });
});

describe('uploadImage checks before uploading', () => {
  const fake = () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const sb = {
      storage: {
        from: () => ({ upload, getPublicUrl: (p: string) => ({ data: { publicUrl: `https://x.supabase.co/m/${p}` } }) }),
      },
    } as unknown as DB;
    return { sb, upload };
  };
  const tiny = new ArrayBuffer(10);

  it.each(['image/svg+xml', 'text/html', 'application/pdf', ''])('refuses %j', async (type) => {
    const { sb, upload } = fake();
    await expect(uploadImage(sb, 'u1', tiny, 'a.png', type)).rejects.toThrow(/PNG, JPEG, WebP, GIF or HEIC/);
    expect(upload).not.toHaveBeenCalled();
  });

  it('refuses anything over 10 MB, Blob or ArrayBuffer', async () => {
    const { sb, upload } = fake();
    await expect(uploadImage(sb, 'u1', new ArrayBuffer(10 * 1048576 + 1), 'a.png', 'image/png')).rejects.toThrow(/10 MB/);
    await expect(uploadImage(sb, 'u1', { size: 10 * 1048576 + 1 } as Blob, 'a.png', 'image/png')).rejects.toThrow(/10 MB/);
    expect(upload).not.toHaveBeenCalled();
  });

  it('accepts exactly 10 MB and a content type in any case with spaces', async () => {
    const { sb, upload } = fake();
    await uploadImage(sb, 'u1', new ArrayBuffer(10 * 1048576), 'a.png', ' IMAGE/PNG ');
    expect(upload.mock.calls[0][2]).toEqual({ contentType: 'image/png', upsert: false });
  });

  it('stores the file under the uploader with a cleaned-up, lowercased extension', async () => {
    const { sb, upload } = fake();
    const url = await uploadImage(sb, 'u1', tiny, 'फ़ोटो.J"P<G', 'image/jpeg');
    const path = upload.mock.calls[0][0] as string;
    expect(path).toMatch(/^u1\/\d+-[a-z0-9]{1,6}\.jpg$/);
    expect(url).toBe(`https://x.supabase.co/m/${path}`);
  });

  it('falls back to .jpg when the extension has nothing usable', async () => {
    const { sb, upload } = fake();
    await uploadImage(sb, 'u1', tiny, 'photo.😀', 'image/jpeg');
    expect(upload.mock.calls[0][0]).toMatch(/\.jpg$/);
  });

  it('IMAGE_MIME_TYPES has no SVG (it can carry script)', () => {
    expect(IMAGE_MIME_TYPES.some((t) => t.includes('svg'))).toBe(false);
  });
});

describe('library file types', () => {
  it('the accept list and MIME list match and have no duplicates', () => {
    expect(LIBRARY_FILE_ACCEPT).toBe('.pdf,.zip,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg');
    expect(new Set(LIBRARY_MIME_TYPES).size).toBe(LIBRARY_MIME_TYPES.length);
    expect(LIBRARY_MIME_TYPES).toContain('image/jpeg');
  });
});

describe('saveCampusItem validation', () => {
  // Validation runs before any request; a client that throws proves nothing was sent.
  const sb = new Proxy({}, { get: () => () => expect.fail('no request should be made') }) as unknown as DB;
  const save = (kind: Parameters<typeof saveCampusItem>[1], v: Record<string, string>, id: string | null = null) =>
    saveCampusItem(sb, kind, id, v);

  it('events need a real start time and a title, and the end after the start', async () => {
    await expect(save('event', { starts_at: '', title: 'x' })).rejects.toThrow('Start time must look like 2026-11-24 14:30.');
    await expect(save('event', { starts_at: '2026-02-30 10:00', title: 'x' })).rejects.toThrow(/Start time must look like/);
    await expect(save('event', { starts_at: '2026-11-24 14:30', title: '   ' })).rejects.toThrow('Title is required.');
    await expect(save('event', { starts_at: '2026-11-24 14:30', ends_at: '2026-11-24 14:30', title: 'x' })).rejects.toThrow(
      'The end time must be after the start.',
    );
    await expect(save('event', { starts_at: '2026-11-24 14:30', ends_at: 'soon', title: 'x' })).rejects.toThrow(/End time must look like/);
  });

  it('ids must be whole numbers', async () => {
    await expect(save('event', { starts_at: '2026-11-24 14:30', title: 'x', thread_id: '1.5' })).rejects.toThrow(
      'Thread id must be a whole number.',
    );
    await expect(save('exam', { label: 'Mid-sem', starts_on: '2026-10-01', semester: 'three' })).rejects.toThrow(
      'Semester must be a whole number.',
    );
  });

  it('dates must be YYYY-MM-DD', async () => {
    await expect(save('exam', { label: 'Mid-sem', starts_on: '1/10/2026' })).rejects.toThrow('Start date must look like 2026-12-01.');
    await expect(save('deadline', { title: 'Fees', on_date: '' })).rejects.toThrow('Date must look like 2026-12-01.');
  });

  it('societies need a known tint, and a lead when new', async () => {
    await expect(save('society', { name: 'X', tint: 'red' })).rejects.toThrow('Tint must be accent, accent2 or neutral.');
    await expect(save('society', { name: 'X' })).rejects.toThrow('A new society needs its first lead.');
    await expect(save('society', { name: '', lead: '' }, 's1')).rejects.toThrow('Name is required.');
  });
});

describe('acceptedByName', () => {
  it('prefers the society an answer was posted as', () => {
    expect(acceptedByName({ society: { name: 'IEEE DTU' }, author: { handle: 'asha' } })).toBe('IEEE DTU');
  });
  it('falls back to the author, and to "[deleted user]" with no @ when they are gone', () => {
    expect(acceptedByName({ society: null, author: { handle: 'asha' } })).toBe('@asha');
    expect(acceptedByName({ society: null, author: null })).toBe('[deleted user]');
  });
});

describe('composer helpers', () => {
  /** A query builder that records each call and resolves to `result`. */
  function fakeDb(result: { data: unknown; error: unknown }) {
    const calls: [string, ...unknown[]][] = [];
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'update', 'delete', 'eq', 'maybeSingle']) q[m] = (...a: unknown[]) => (calls.push([m, ...a]), q);
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok);
    const from = vi.fn((t: string) => (calls.push(['from', t]), q));
    return { sb: { from } as never, from, calls };
  }

  it('suggestWikiEdit refuses an edit that changes nothing, without writing', async () => {
    const { sb, from } = fakeDb({ data: null, error: null });
    await expect(
      suggestWikiEdit(sb, { articleId: 1, userId: 'u1', summary: 'tidy', body: 'Same text.\n', oldBody: 'Same text.' }),
    ).rejects.toThrow('You haven’t changed the guide yet.');
    expect(from).not.toHaveBeenCalled();
  });

  it('getDraft never queries for a malformed id', async () => {
    const { sb, from } = fakeDb({ data: null, error: null });
    expect(await getDraft(sb, 'u1', 'not-a-uuid')).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it('getDraft scopes the lookup to the student', async () => {
    const { sb, calls } = fakeDb({ data: { id: 'd' }, error: null });
    await getDraft(sb, 'u1', '0b6c5b1e-2f43-4c6e-9d0a-3c2b1a0f9e8d');
    expect(calls).toContainEqual(['eq', 'user_id', 'u1']);
  });

  it('deleteDraft does not throw when the delete fails: the post is already published', async () => {
    const { sb } = fakeDb({ data: null, error: { message: 'boom' } });
    await expect(deleteDraft(sb, 'u1', 'd1')).resolves.toBeUndefined();
  });

  it('setThreadAttachment writes the same attachment JSON as before', async () => {
    const { sb, calls } = fakeDb({ data: null, error: null });
    await setThreadAttachment(sb, 7, { name: 'unit4.pdf', bytes: 2_516_582, subject: 'CO201', libraryItemId: 42 });
    expect(calls).toContainEqual(['update', { attachment: { name: 'unit4.pdf', size: '2.4 MB', subject: 'CO201', library_item_id: 42 } }]);
    expect(calls).toContainEqual(['eq', 'id', 7]);
  });

  it('setThreadAttachment throws when the update fails', async () => {
    const { sb } = fakeDb({ data: null, error: { message: 'permission denied' } });
    await expect(setThreadAttachment(sb, 7, { name: 'a', bytes: 1, subject: 'X', libraryItemId: 1 })).rejects.toThrow('permission denied');
  });

  it('fileSizeLabel rounds to one decimal in MB', () => {
    expect(fileSizeLabel(1048576)).toBe('1.0 MB');
    expect(fileSizeLabel(0)).toBe('0.0 MB');
  });
});

describe('route helpers', () => {
  /** A fake client: `rows(table, from, to)` answers each request; `range` is honoured for paging. */
  function fakeDb(rows: (table: string, from: number, to: number) => unknown) {
    const ranges: [number, number][] = [];
    const from = (table: string) => {
      let r: [number, number] = [0, 999];
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'is', 'eq', 'order', 'maybeSingle']) q[m] = () => q;
      q.range = (a: number, b: number) => ((r = [a, b]), table === 'threads' && ranges.push(r), q);
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows(table, ...r), error: null }).then(ok);
      return q;
    };
    return { sb: { from } as never, ranges };
  }

  it('getSitemapEntries reads threads 1000 at a time until a short page', async () => {
    const page = (n: number, start: number) =>
      Array.from({ length: n }, (_, i) => ({ id: start + i, updated_at: 'u', board: { slug: 'b' } }));
    const { sb, ranges } = fakeDb((t, from) => (t === 'threads' ? (from === 0 ? page(1000, 1) : page(3, 1001)) : []));
    const { threads } = await getSitemapEntries(sb);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(threads).toHaveLength(1003);
    expect(threads[1002]).toEqual({ id: 1003, updated_at: 'u', boardSlug: 'b' });
  });

  it('getSitemapEntries leaves out a thread whose board it cannot see', async () => {
    const { sb } = fakeDb((t) => (t === 'threads' ? [{ id: 1, updated_at: 'u', board: null }] : []));
    expect((await getSitemapEntries(sb)).threads).toEqual([]);
  });

  it('threadBoardSlug is null for a missing thread', async () => {
    expect(await threadBoardSlug(fakeDb(() => null).sb, 5)).toBeNull();
    expect(await threadBoardSlug(fakeDb(() => ({ board: { slug: 'coe' } })).sb, 5)).toBe('coe');
  });
});

describe('dbErrorMessage', () => {
  it('words a refused length check by its constraint', () => {
    expect(
      dbErrorMessage({ code: '23514', message: 'new row for relation "replies" violates check constraint "replies_body_check"' }),
    ).toBe('A reply can be up to 10,000 characters.');
    expect(
      dbErrorMessage({ code: '23514', message: 'new row for relation "threads" violates check constraint "threads_title_check"' }),
    ).toBe('A title needs 3 to 140 characters.');
  });

  it('has a fallback for checks it does not know, and words duplicates', () => {
    expect(dbErrorMessage({ code: '23514', message: 'violates check constraint "something_new"' })).toMatch(/Check its length/);
    expect(dbErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "x"' })).toBe('That already exists.');
  });

  it("keeps every other message, including the database's own", () => {
    expect(dbErrorMessage({ code: 'DT429', message: 'Slow down a little — try again in 3 minutes.' })).toBe(
      'Slow down a little — try again in 3 minutes.',
    );
    expect(dbErrorMessage({ message: 'Failed to fetch' })).toBe('Failed to fetch');
  });
});

describe('failedBecause', () => {
  it('says to check the connection when the request never arrived', () => {
    expect(failedBecause('save your vote', new Error('TypeError: Failed to fetch'))).toBe(
      'Couldn’t save your vote. Check your connection and try again.',
    );
    expect(failedBecause('RSVP', 'weird')).toBe('Couldn’t RSVP. Check your connection and try again.');
  });
  it("gives the database's reason otherwise", () => {
    expect(failedBecause('save your vote', new Error('Slow down a little — try again in 3 minutes.'))).toBe(
      'Couldn’t save your vote. Slow down a little — try again in 3 minutes.',
    );
  });
});

describe('unreadNotificationCount', () => {
  const client = (result: { count: number | null; error: { message: string } | null }) =>
    ({ from: () => ({ select: () => ({ is: async () => result }) }) }) as unknown as DB;
  it('returns the count', async () => {
    expect(await unreadNotificationCount(client({ count: 3, error: null }))).toBe(3);
    expect(await unreadNotificationCount(client({ count: null, error: null }))).toBe(0);
  });
  it('throws when the count fails, so the badge keeps its last number instead of showing 0', async () => {
    await expect(unreadNotificationCount(client({ count: null, error: { message: 'TypeError: Failed to fetch' } }))).rejects.toThrow();
  });
});

describe('mediaPaths', () => {
  const u = '0b2c6a1e-1111-4222-8333-944455556666';
  it('finds media files in image markdown, URLs and storage paths, once each', () => {
    const url = `https://x.supabase.co/storage/v1/object/public/media/${u}/1700-ab.png`;
    expect(mediaPaths([`Look ![a](${url}) and ![b](${url})`, `/media/${u}/cover.jpg`, null, undefined])).toEqual([
      `${u}/1700-ab.png`,
      `${u}/cover.jpg`,
    ]);
  });
  it('ignores text that only looks like it', () => {
    expect(mediaPaths(['/media/not-a-user/x.png', 'https://example.com/library/abc.pdf', 'media/x'])).toEqual([]);
  });
});

describe('openRoom', () => {
  const rooms = [{ slug: 'global' }, { slug: 'hostel' }];
  it('opens the requested room when it exists', () => {
    expect(openRoom(rooms, 'hostel')).toBe('hostel');
    expect(openRoom(rooms, null)).toBe('global');
  });
  it('opens the first room for one that is gone', () => {
    expect(openRoom(rooms, 'old-room')).toBe('global');
    expect(openRoom([{ slug: 'placements' }], 'old-room')).toBe('placements');
  });
  it('trusts the request until the rooms have loaded', () => {
    expect(openRoom(null, 'hostel')).toBe('hostel');
    expect(openRoom([], 'hostel')).toBe('hostel');
  });
});

describe('searchSubjects', () => {
  const capture = () => {
    const seen: string[] = [];
    const q = { select: () => q, or: (f: string) => (seen.push(f), q), order: () => q, limit: async () => ({ data: [], error: null }) };
    return { sb: { from: () => q } as unknown as DB, seen };
  };
  it('searches codes and names for what was typed', async () => {
    const { sb, seen } = capture();
    await searchSubjects(sb, ' CO201 ');
    expect(seen).toEqual(['code.ilike.%CO201%,name.ilike.%CO201%']);
  });
  it('drops wildcards and filter syntax, so "_" or "*" no longer match everything', async () => {
    const { sb, seen } = capture();
    await searchSubjects(sb, 'Data_Str*uc(tures),"x"');
    expect(seen).toEqual(['code.ilike.%DataStructuresx%,name.ilike.%DataStructuresx%']);
  });
  it('asks nothing when only symbols were typed', async () => {
    const { sb, seen } = capture();
    expect(await searchSubjects(sb, '_%*')).toEqual([]);
    expect(seen).toEqual([]);
  });
});

describe('posts that fail halfway are taken down again', () => {
  // A fake client: inserting into `fail` errors; every other insert returns row 7. Deletes are recorded.
  const client = (fail: string) => {
    const deleted: [string, unknown][] = [];
    const from = (table: string) => {
      const res = table === fail ? { data: null, error: { message: 'nope' } } : { data: { id: 7 }, error: null };
      const q: Record<string, unknown> = {
        insert: () => q,
        select: () => q,
        single: async () => res,
        delete: () => ({ eq: async (_c: string, v: unknown) => (deleted.push([table, v]), { error: null }) }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(res).then(ok),
      };
      return q;
    };
    return { sb: { from } as unknown as DB, deleted };
  };
  const poll = { boardId: 'b', userId: 'u', kind: 'poll' as const, title: 'Which?', body: '', tags: [], pollOptions: ['A', 'B'] };
  const team = { userId: 'u', category: 'hackathon', eventName: 'E', title: 'T', description: '', deadlineOn: null };

  it('a poll whose options fail is deleted, and the error still reaches the caller', async () => {
    const { sb, deleted } = client('poll_options');
    await expect(createThread(sb, poll)).rejects.toThrow('nope');
    expect(deleted).toEqual([['threads', 7]]);
  });
  it('a team whose roles or owner membership fail is deleted', async () => {
    for (const fail of ['team_roles', 'team_members']) {
      const { sb, deleted } = client(fail);
      await expect(createTeam(sb, { ...team, roles: [{ name: 'Designer', filled: false }] })).rejects.toThrow('nope');
      expect(deleted).toEqual([['teams', 7]]);
    }
  });
  it('a post that saves completely is left alone', async () => {
    const { sb, deleted } = client('none');
    expect(await createThread(sb, poll)).toBe(7);
    expect(await createTeam(sb, { ...team, roles: [] })).toBe(7);
    expect(deleted).toEqual([]);
  });
});
