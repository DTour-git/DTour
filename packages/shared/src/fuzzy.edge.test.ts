import { describe, expect, it } from 'vitest';
import { MOBILE_SCOPES, SEARCH_KINDS, WEB_SCOPES, fuzzy, parseQuery, rank, segments, titleWords, type SearchDoc } from './fuzzy';

const doc = (title: string, route = `/t/${title}`): SearchDoc => ({
  kind: 'Thread',
  icon: 'chat-circle',
  title,
  sub: '',
  body: '',
  route,
  popularity: 0,
});

// Scoring must match the prototype exactly: +8 for a char right after the previous hit, +1 otherwise,
// +6 more at a word start (index 0 or after whitespace - — : # @ ( ), minus 0.02 per character of text.
describe('fuzzy scoring, point by point', () => {
  it.each([
    ['a', 'a', 1 + 6 - 0.02],
    ['ab', 'ab', 1 + 6 + 8 - 0.04],
    ['ab', 'axb', 1 + 6 + 1 - 0.06],
    ['b', 'ab', 1 - 0.04],
    ['b', 'a b', 1 + 6 - 0.06],
    ['ab', 'a b', 1 + 6 + 1 + 6 - 0.06],
    ['abc', 'abc', 1 + 6 + 8 + 8 - 0.06],
  ])('fuzzy(%j, %j) = %d', (q, text, score) => {
    expect(fuzzy(q, text)!.score).toBeCloseTo(score, 10);
  });

  it.each([' ', '-', '—', ':', '#', '@', '('])('a char after %j counts as a word start', (sep) => {
    expect(fuzzy('b', `a${sep}b`)!.score).toBeCloseTo(1 + 6 - 0.06, 10);
  });

  it.each(['.', '_', '/', ')', ',', "'"])('a char after %j does not', (sep) => {
    expect(fuzzy('b', `a${sep}b`)!.score).toBeCloseTo(1 - 0.06, 10);
  });

  it('takes the first occurrence greedily, like the prototype', () => {
    // "s" binds to the first s, so the later word-start "sem" earns nothing extra.
    expect(fuzzy('se', 'ds end-sem')!.hits).toEqual([1, 3]);
  });

  it('expects a lowercased query (parseQuery lowercases it) and matches text case-insensitively', () => {
    expect(fuzzy('dsa', 'DsA')).not.toBeNull();
    expect(fuzzy('DSA', 'dsa')).toBeNull();
  });

  it('spaces in the query, leading, trailing or repeated, change nothing', () => {
    const plain = fuzzy('dsa', 'DSA papers')!;
    expect(fuzzy('  d s  a ', 'DSA papers')).toEqual(plain);
    expect(fuzzy('   ', 'anything')).toEqual({ score: -0.16, hits: [] });
  });

  it('empty text matches only an empty query', () => {
    expect(fuzzy('', '')).toEqual({ score: 0, hits: [] });
    expect(fuzzy('a', '')).toBeNull();
  });

  it('a query longer than the text never matches', () => {
    expect(fuzzy('abcd', 'abc')).toBeNull();
  });
});

describe('fuzzy with unicode and Hindi', () => {
  it('matches Devanagari by code unit, with word starts after spaces', () => {
    const m = fuzzy('नो', 'हिंदी नोट्स')!;
    expect(m.hits).toEqual([6, 7]);
    expect(m.score).toBeCloseTo(1 + 6 + 8 - 11 * 0.02, 10);
  });

  it('keeps hit positions aligned with the original text when lowercasing changes its length (bug fixed)', () => {
    // "İ".toLowerCase() is two code units, which used to shift every later hit by one.
    const text = 'İİ pyq';
    const m = fuzzy('pyq', text)!;
    expect(m.hits).toEqual([3, 4, 5]);
    expect(
      segments(text, m.hits)
        .filter((s) => s.hit)
        .map((s) => s.text),
    ).toEqual(['pyq']);
  });

  it('highlights whole emoji when both halves match', () => {
    const m = fuzzy('🙏', 'thanks 🙏')!;
    expect(segments('thanks 🙏', m.hits)).toEqual([
      { text: 'thanks ', hit: false },
      { text: '🙏', hit: true },
    ]);
  });
});

describe('fuzzy on very long text', () => {
  it('is linear: a 100k-character title with no match returns quickly', () => {
    const t = performance.now();
    expect(fuzzy('zzzzzzzzzz', 'a'.repeat(100_000))).toBeNull();
    expect(performance.now() - t).toBeLessThan(200);
  });

  it('the length penalty makes a long title lose to a short one with the same hits', () => {
    const short = fuzzy('dsa', 'DSA')!;
    const long = fuzzy('dsa', `DSA ${'x'.repeat(500)}`)!;
    expect(long.score).toBeCloseTo(short.score - (504 - 3) * 0.02, 10);
  });
});

describe('segments', () => {
  it('handles empty text, no hits, all hits, and out-of-range or unsorted hits', () => {
    expect(segments('', [])).toEqual([]);
    expect(segments('abc', [])).toEqual([{ text: 'abc', hit: false }]);
    expect(segments('abc', [2, 0, 1])).toEqual([{ text: 'abc', hit: true }]);
    expect(segments('ab', [5])).toEqual([{ text: 'ab', hit: false }]);
  });
});

describe('rank', () => {
  it('keeps server order between equal scores (stable sort)', () => {
    const out = rank([doc('pyq a', '/1'), doc('pyq b', '/2'), doc('pyq c', '/3')], 'pyq');
    expect(new Set(out.map((r) => r.match.score)).size).toBe(1);
    expect(out.map((r) => r.route)).toEqual(['/1', '/2', '/3']);
  });

  it('breaks a tie in hits by length: the shorter title wins', () => {
    const out = rank([doc('DSA notes and more'), doc('DSA notes')], 'dsa');
    expect(out.map((r) => r.title)).toEqual(['DSA notes', 'DSA notes and more']);
  });

  it('ranks consecutive word-start hits above scattered ones', () => {
    const out = rank([doc('dark side of algorithms'), doc('DSA notes')], 'dsa');
    expect(out.map((r) => r.match.score)).toEqual([23 - 9 * 0.02, 21 - 23 * 0.02]);
    expect(out[0].title).toBe('DSA notes');
  });

  it('respects the limit, including 0', () => {
    const docs = Array.from({ length: 50 }, (_, i) => doc(`thread ${i}`));
    expect(rank(docs, 't')).toHaveLength(40);
    expect(rank(docs, 't', 5)).toHaveLength(5);
    expect(rank(docs, 't', 0)).toEqual([]);
  });

  it('copies each document and adds its match and segments', () => {
    const d = doc('Mess menu');
    const [r] = rank([d], 'mm');
    expect(r).toMatchObject({ ...d, match: { hits: [0, 5] } });
    expect(r.segs.map((s) => s.hit)).toEqual([true, false, true, false]);
    expect(d).not.toHaveProperty('match');
  });

  it('an empty candidate list gives an empty result', () => {
    expect(rank([], 'x')).toEqual([]);
  });
});

describe('parseQuery', () => {
  it('a bare prefix gives an empty query of that kind', () => {
    expect(parseQuery('@', null)).toEqual({ q: '', kind: 'Person' });
    expect(parseQuery('#', 'Thread')).toEqual({ q: '', kind: 'Board' });
    expect(parseQuery('LIB:', null)).toEqual({ q: '', kind: 'Library' });
  });

  it('only the first prefix counts, and only at the start', () => {
    expect(parseQuery('@#x', null)).toEqual({ q: '#x', kind: 'Person' });
    expect(parseQuery('dsa @riya', 'Thread')).toEqual({ q: 'dsa @riya', kind: 'Thread' });
  });

  it('keeps Hindi as written and lowercases Latin text', () => {
    expect(parseQuery('  नोट्स DSA ', null)).toEqual({ q: 'नोट्स dsa', kind: null });
  });
});

describe('search scopes', () => {
  it('every scope maps to a known kind, and mobile is a subset of web', () => {
    for (const k of [...Object.values(WEB_SCOPES), ...Object.values(MOBILE_SCOPES)]) {
      if (k) expect(SEARCH_KINDS).toContain(k);
    }
    for (const [label, kind] of Object.entries(MOBILE_SCOPES)) expect(WEB_SCOPES[label]).toBe(kind);
  });
});

describe('titleWords', () => {
  it('drops non-ASCII words, as the SQL in similar_threads does', () => {
    expect(titleWords('परीक्षा DSA end-sem')).toEqual(['dsa', 'end', 'sem']);
    expect(titleWords('')).toEqual([]);
    expect(titleWords('a an to')).toEqual([]);
    expect(titleWords('CO201 v2.0')).toEqual(['co201']);
  });
});
