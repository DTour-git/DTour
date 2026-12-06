import { describe, expect, it } from 'vitest';
import { scrubEvent } from './monitoring';

describe('scrubEvent edge cases', () => {
  it('returns the same object, changed in place', () => {
    const e = { user: { id: 'u1' } };
    expect(scrubEvent(e)).toBe(e);
  });

  it('leaves an event with nothing personal untouched', () => {
    const e = { message: 'boom', level: 'error', tags: { app: 'web' }, user: undefined };
    expect(scrubEvent({ ...e })).toEqual(e);
  });

  it('keeps a numeric id, including 0', () => {
    expect(scrubEvent({ user: { id: 0 } }).user).toEqual({ id: 0 });
    expect(scrubEvent({ user: { id: 42, ip_address: '{{auto}}' } as { id: number } }).user).toEqual({ id: 42 });
  });

  it('drops a user whose id is null or missing', () => {
    expect(scrubEvent({ user: { id: null } as unknown as { id?: string } }).user).toBeUndefined();
    expect(scrubEvent({ user: {} }).user).toBeUndefined();
  });

  it('reads User-Agent in either case and drops every other header', () => {
    expect(scrubEvent({ request: { url: '/x', headers: { 'User-Agent': 'UA', Cookie: 'c' } } }).request).toEqual({
      url: '/x',
      headers: { 'user-agent': 'UA' },
    });
    expect(scrubEvent({ request: { url: '/x', headers: { cookie: 'c' } } }).request).toEqual({ url: '/x', headers: undefined });
    expect(scrubEvent({ request: { url: '/x' } }).request).toEqual({ url: '/x', headers: undefined });
  });

  it('strips the query string and fragment however they are combined', () => {
    const url = (u: string) => scrubEvent({ request: { url: u } }).request?.url;
    expect(url('https://dtour.in/login#access_token=secret&x?y')).toBe('https://dtour.in/login');
    expect(url('/auth/callback?code=abc')).toBe('/auth/callback');
    expect(url('/u/राहुल?email=a@dtu.ac.in')).toBe('/u/राहुल');
    expect(url('?only=query')).toBe('');
    expect(scrubEvent({ request: {} }).request).toEqual({ url: undefined, headers: undefined });
  });

  it('drops data from every breadcrumb and tolerates an empty list', () => {
    const e = scrubEvent({ breadcrumbs: [{ data: 1 }, {}, { data: { body: 'secret' } }] });
    expect(e.breadcrumbs).toEqual([{}, {}, {}]);
    expect(scrubEvent({ breadcrumbs: [] }).breadcrumbs).toEqual([]);
  });

  it('does not add keys the event did not have', () => {
    expect(Object.keys(scrubEvent({ message: 'x' } as object))).toEqual(['message']);
  });
});
