import { describe, expect, it, test } from 'vitest';
import { canonicalSegment, canonicalSlug, parseId, withQuery } from './routes';

describe('parseId', () => {
  test('accepts positive whole numbers', () => {
    expect(parseId('1')).toBe(1);
    expect(parseId('123456')).toBe(123456);
  });
  test('rejects anything the threads query would fail on', () => {
    for (const raw of ['', '0', '-1', '01', '1.5', '1e3', 'abc', ' 1', '0x10', '99999999999999999999']) expect(parseId(raw)).toBeNull();
  });
});

describe('canonicalSlug', () => {
  it('drops a leading @ and lowercases', () => {
    expect(canonicalSlug('@Priya.S')).toBe('priya.s');
    expect(canonicalSlug('COE-SEM-3')).toBe('coe-sem-3');
    expect(canonicalSlug('%40Priya.S')).toBe('priya.s');
    expect(canonicalSlug('100%')).toBe('100%');
    expect(canonicalSlug('already-fine')).toBe('already-fine');
  });
});

describe('withQuery', () => {
  it('keeps the query string, repeated keys included', () => {
    expect(withQuery('/b/coe', {})).toBe('/b/coe');
    expect(withQuery('/b/coe', { tab: 'new', limit: '40', x: undefined })).toBe('/b/coe?tab=new&limit=40');
    expect(withQuery('/u/a', { tag: ['a', 'b'] })).toBe('/u/a?tag=a&tag=b');
  });
});

describe('canonicalSegment', () => {
  it('is stable, so a redirect to it never redirects again', () => {
    for (const raw of ['%40E2E.Student', 'Academics', 'a%20b', 'a b', '!', '%E0%A4%AA', '100%', 'fine'])
      expect(canonicalSegment(canonicalSegment(raw)), raw).toBe(canonicalSegment(raw));
    expect(canonicalSegment('fine')).toBe('fine');
  });
});
