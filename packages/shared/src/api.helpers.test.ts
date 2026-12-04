import { describe, expect, it } from 'vitest';
import { handleProblem, handleStatusMessage, normalizeHandle, reportedNoun, titleFromMessage } from './api';

describe('handles', () => {
  it('normalizeHandle trims, drops one leading @ and lowercases', () => {
    expect(normalizeHandle('  @Aarav.K ')).toBe('aarav.k');
    expect(normalizeHandle('mehul_g')).toBe('mehul_g');
    expect(normalizeHandle('@@x')).toBe('@x');
  });

  it.each(['abc', 'aarav.k', '2k24_coe', '@Aarav.K', 'a'.repeat(24)])('accepts %s', (h) => {
    expect(handleProblem(h)).toBeNull();
  });

  it.each(['ab', 'a'.repeat(25), '.aarav', '_aarav', 'aar av', 'aarav-k', 'aarav!', ''])('refuses %j', (h) => {
    expect(handleProblem(h)).toMatch(/^Handles are 3–24 characters/);
  });

  it('explains each status in the handle the student typed', () => {
    expect(handleStatusMessage('invalid', 'x')).toBe(handleProblem('x'));
    expect(handleStatusMessage('reserved', '@Admin')).toBe('@admin is reserved. Try another.');
    expect(handleStatusMessage('taken', 'aarav.k')).toBe('@aarav.k is taken. Try another.');
    expect(handleStatusMessage('held', 'old.name')).toBe('@old.name was someone’s handle recently and is held for them. Try another.');
    expect(handleStatusMessage('yours', 'aarav.k')).toBeNull();
    expect(handleStatusMessage('available', 'aarav.k')).toBeNull();
  });
});

describe('reportedNoun', () => {
  it('names what was reported in the mod queue', () => {
    expect(reportedNoun('lounge')).toBe('message');
    expect(reportedNoun('talk')).toBe('comment');
    expect(reportedNoun('thread')).toBe('thread');
    expect(reportedNoun('reply')).toBe('reply');
  });
});

describe('titleFromMessage', () => {
  it('collapses whitespace and keeps short messages whole', () => {
    expect(titleFromMessage('  anyone up for\n\nchai   at Nescafe? ')).toBe('anyone up for chai at Nescafe?');
  });

  it('keeps exactly 80 characters', () => {
    const s = 'a'.repeat(80);
    expect(titleFromMessage(s)).toBe(s);
  });

  it('cuts longer ones at a word boundary and adds an ellipsis', () => {
    const t = titleFromMessage(`${'word '.repeat(30)}end`);
    expect(t.endsWith('word…')).toBe(true);
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t).not.toMatch(/\s…$/);
  });

  it('cuts a single long word at 79 characters', () => {
    expect(titleFromMessage('x'.repeat(100))).toBe(`${'x'.repeat(79)}…`);
  });
});
