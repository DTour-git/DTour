import { describe, expect, it } from 'vitest';
import { canonicalPath, isLibraryHome, shortLinkId } from './early-redirect';

describe('canonicalPath', () => {
  it('lowercases the first segment of /u, /b and /wiki, keeping the rest', () => {
    expect(canonicalPath('/b/CAMPUS-BUZZ')).toBe('/b/campus-buzz');
    expect(canonicalPath('/b/Campus-Buzz/12')).toBe('/b/campus-buzz/12');
    expect(canonicalPath('/u/@Priya.S')).toBe('/u/priya.s');
    expect(canonicalPath('/u/%40priya')).toBe('/u/priya');
    expect(canonicalPath('/wiki/Hostel-Guide')).toBe('/wiki/hostel-guide');
  });
  it('leaves canonical and other paths alone', () => {
    for (const p of [
      '/b/campus-buzz',
      '/b/campus-buzz/12',
      '/u/priya',
      '/wiki/hostel-guide',
      '/library/COE/3',
      '/boards',
      '/',
      '/b',
      '/b/',
    ])
      expect(canonicalPath(p)).toBeNull();
  });
  it('never redirects to an empty segment', () => {
    expect(canonicalPath('/u/@')).toBeNull();
  });
});

describe('shortLinkId and isLibraryHome', () => {
  it('finds the id in /t/<id> only', () => {
    expect(shortLinkId('/t/123')).toBe('123');
    expect(shortLinkId('/t/123/')).toBe('123');
    expect(shortLinkId('/t/abc')).toBe('abc');
    expect(shortLinkId('/t/1/x')).toBeNull();
    expect(shortLinkId('/teams')).toBeNull();
  });
  it('matches the Library front door only', () => {
    expect(isLibraryHome('/library')).toBe(true);
    expect(isLibraryHome('/library/')).toBe(true);
    expect(isLibraryHome('/library/COE/3')).toBe(false);
  });
});
