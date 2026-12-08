import { describe, expect, it } from 'vitest';
import { shareMessage, siteOrigin } from './share';

describe('siteOrigin', () => {
  it('keeps only the origin of an http(s) address', () => {
    expect(siteOrigin('https://dtour.in')).toBe('https://dtour.in');
    expect(siteOrigin(' https://dtour.in/// ')).toBe('https://dtour.in');
    expect(siteOrigin('https://dtour.in/some/path?x=1')).toBe('https://dtour.in');
    expect(siteOrigin('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('refuses anything else', () => {
    for (const v of [undefined, null, '', 'dtour.in', 'javascript:alert(1)', 'ftp://dtour.in', 'not a url']) {
      expect(siteOrigin(v), String(v)).toBeNull();
    }
  });
});

describe('shareMessage', () => {
  it('adds the web link on its own line', () => {
    expect(shareMessage('Best maggi near campus?', '/b/campus-buzz/3', 'https://dtour.in/')).toBe(
      'Best maggi near campus? — DTour\nhttps://dtour.in/b/campus-buzz/3',
    );
    expect(shareMessage('Hostel guide', '/wiki/hostel-guide', 'https://dtour.in', 'DTour Wiki')).toBe(
      'Hostel guide — DTour Wiki\nhttps://dtour.in/wiki/hostel-guide',
    );
  });

  it('falls back to the title alone without a usable site address', () => {
    expect(shareMessage('  A thread ', '/t/1', undefined)).toBe('A thread — DTour');
    expect(shareMessage('A thread', '/t/1', '')).toBe('A thread — DTour');
    expect(shareMessage('A thread', '/t/1', 'dtour.in')).toBe('A thread — DTour');
  });

  it('never builds a link from a path that is not a site path', () => {
    expect(shareMessage('x', 'https://evil.example', 'https://dtour.in')).toBe('x — DTour');
    expect(shareMessage('x', '//evil.example/a', 'https://dtour.in')).toBe('x — DTour');
  });
});
