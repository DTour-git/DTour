import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { isRateLimited, uploadError, uploadLibraryItem } from './api';

const USER = '00000000-0000-4000-8000-00000000e2e1';

/** A client whose requests go to `answer`, with every request recorded. */
function fakeClient(answer: (method: string, url: URL) => Response) {
  const calls: { method: string; url: URL; body: string }[] = [];
  const sb = createClient('http://127.0.0.1:1', 'sb_publishable_test', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        const method = (init?.method ?? 'GET').toUpperCase();
        calls.push({ method, url, body: typeof init?.body === 'string' ? init.body : '' });
        return answer(method, url);
      },
    },
  });
  return { sb, calls };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const item = {
  userId: USER,
  subjectCode: 'CO201',
  kind: 'notes' as const,
  title: 'Unit 1',
  file: new Uint8Array([37, 80, 68, 70]).buffer,
  fileName: 'unit 1.pdf',
  contentType: 'application/pdf',
  size: 4,
};

describe('uploadLibraryItem', () => {
  it('removes the uploaded file when the row is refused', async () => {
    const { sb, calls } = fakeClient((method, url) => {
      if (url.pathname.startsWith('/storage/v1/object/library') && method === 'POST' && !url.pathname.endsWith('/library'))
        return json(200, { Key: 'library/x', Id: 'x' });
      if (url.pathname === '/rest/v1/library_items')
        return json(400, { code: 'DT429', message: 'Slow down a little — try again in 12 minutes.', details: null, hint: null });
      return json(200, []);
    });
    await expect(uploadLibraryItem(sb as never, item)).rejects.toThrow('Slow down a little — try again in 12 minutes.');

    const upload = calls.find((c) => c.method === 'POST' && c.url.pathname.startsWith('/storage/v1/object/library/'));
    const path = decodeURIComponent(upload!.url.pathname.replace('/storage/v1/object/library/', ''));
    expect(path).toMatch(new RegExp(`^${USER}/CO201/\\d+-unit_1\\.pdf$`));
    const removal = calls.find((c) => c.method === 'DELETE' && c.url.pathname === '/storage/v1/object/library');
    expect(JSON.parse(removal!.body)).toEqual({ prefixes: [path] });
  });

  it('keeps the file when the row is saved', async () => {
    const { sb, calls } = fakeClient((method, url) => {
      if (url.pathname === '/rest/v1/library_items') return json(201, { id: 42 });
      return json(200, { Key: 'library/x', Id: 'x' });
    });
    await expect(uploadLibraryItem(sb as never, item)).resolves.toBe(42);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });
});

describe('uploadError', () => {
  it('words a rate-limited upload so isRateLimited() recognises it', () => {
    const e = uploadError('database error, code: DT429');
    expect(e.message).toMatch(/^Slow down a little — /);
    expect(isRateLimited(e)).toBe(true);
  });
  it('words an upload refused by a suspension', () => {
    expect(uploadError('database error, code: DT403').message).toBe("Your account is suspended, so you can't upload files right now.");
  });
  it("keeps Storage's own message otherwise", () => {
    expect(uploadError('The object exceeded the maximum allowed size').message).toBe('The object exceeded the maximum allowed size');
    expect(isRateLimited(uploadError('database error, code: DT4290'))).toBe(false);
  });
  it('is what uploadLibraryItem throws when Storage refuses the file', async () => {
    const { sb, calls } = fakeClient(() =>
      json(500, { statusCode: '500', error: 'DatabaseError', message: 'database error, code: DT429' }),
    );
    await expect(uploadLibraryItem(sb as never, item)).rejects.toThrow(/^Slow down a little/);
    expect(calls.some((c) => c.url.pathname === '/rest/v1/library_items')).toBe(false);
  });
});
