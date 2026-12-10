import { describe, expect, it } from 'vitest';
import { pathDecodes } from './url-path';

describe('pathDecodes', () => {
  it('accepts ordinary and well-escaped paths', () => {
    for (const p of ['/', '/wiki/the-week-before-end-sems', '/u/priya.s', '/library/subject/CO201', '/b/x/%E0%A4%A6', '/u/%40priya.s'])
      expect(pathDecodes(p), p).toBe(true);
  });
  it('refuses broken escapes', () => {
    for (const p of ['/wiki/%E0%A4', '/u/%ZZ', '/b/%', '/t/%C0%80']) expect(pathDecodes(p), p).toBe(false);
  });
});
