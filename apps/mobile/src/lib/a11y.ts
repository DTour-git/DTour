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

/**
 * One notification row read as a sentence, e.g. "Unread. @asha replied to your thread. Great point. 2h ago".
 * Unread rows are only shown by colour, so the reader has to say it.
 */
export function notificationLabel(n: {
  unread: boolean;
  actor?: string | null;
  text: string;
  snippet?: string | null;
  when: string;
}): string {
  const who = n.actor === undefined ? '' : `@${n.actor ?? 'someone'} `;
  return [n.unread ? 'Unread' : null, `${who}${n.text}`, n.snippet || null, n.when].filter(Boolean).join('. ');
}
