// Screen-reader wording shared by several screens, so VoiceOver and TalkBack say the same thing everywhere.

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "Upvote, 12 points" / "Remove upvote, 1 point": what the button does next and the score now. */
export function voteLabel(voted: boolean, score: number): string {
  return `${voted ? 'Remove upvote' : 'Upvote'}, ${plural(score, 'point')}`;
}

/** "Like, 3 likes" / "Unlike, 1 like": for heart / thumbs-up style toggles with a count. */
export function likeLabel(liked: boolean, count: number, noun = 'like'): string {
  return `${liked ? 'Unlike' : 'Like'}, ${plural(count, noun)}`;
}

/** "4 replies", "1 reply". */
export function countLabel(count: number, one: string, many?: string): string {
  return plural(count, one, many);
}
