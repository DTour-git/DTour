import { describe, expect, it } from 'vitest';
import { countLabel, likeLabel, voteLabel } from './a11y';

describe('voteLabel', () => {
  it('says what the press does and the current score', () => {
    expect(voteLabel(false, 12)).toBe('Upvote, 12 points');
    expect(voteLabel(true, 13)).toBe('Remove upvote, 13 points');
  });
  it('uses the singular for one point and the plural for zero or negative', () => {
    expect(voteLabel(true, 1)).toBe('Remove upvote, 1 point');
    expect(voteLabel(false, 0)).toBe('Upvote, 0 points');
    expect(voteLabel(false, -2)).toBe('Upvote, -2 points');
  });
});

describe('likeLabel', () => {
  it('toggles between like and unlike', () => {
    expect(likeLabel(false, 3)).toBe('Like, 3 likes');
    expect(likeLabel(true, 1)).toBe('Unlike, 1 like');
    expect(likeLabel(false, 2, 'heart')).toBe('Like, 2 hearts');
  });
});

describe('countLabel', () => {
  it('pluralises', () => {
    expect(countLabel(1, 'reply', 'replies')).toBe('1 reply');
    expect(countLabel(4, 'reply', 'replies')).toBe('4 replies');
  });
});
