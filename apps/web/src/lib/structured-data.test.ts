import { describe, expect, it } from 'vitest';
import { DELETED_PERSON, type PersonLite, type ReplyNode } from '@dtour/shared';
import { SITE_URL } from './seo';
import { articleJsonLd, jsonLdScript, threadJsonLd, type ThreadData } from './structured-data';

const person = (handle: string, display_name: string | null = null): PersonLite => ({
  id: `id-${handle}`,
  handle,
  display_name,
  branch_code: null,
  grad_year: null,
  tint: 'neutral' as PersonLite['tint'],
  karma: 0,
});

const reply = (id: number, score: number, extra: Partial<ReplyNode> = {}): ReplyNode => ({
  id,
  thread_id: 7,
  parent_id: null,
  body: `Reply **${id}**`,
  score,
  created_at: '2026-11-02T10:00:00Z',
  edited_at: null,
  deleted_at: null,
  author: person(`r${id}`),
  society: null,
  children: [],
  myVote: 0,
  ...extra,
});

const thread = (extra: Partial<ThreadData['thread']> = {}): ThreadData['thread'] => ({
  id: 7,
  title: 'Is the library open on Sunday?',
  body: 'Asking for **end sems**.',
  standfirst: null,
  kind: 'thread',
  score: 12,
  reply_count: 3,
  created_at: '2026-11-01T09:00:00Z',
  edited_at: null,
  accepted_reply_id: null,
  author: person('priya.s', 'Priya'),
  society: null,
  ...extra,
});

describe('threadJsonLd', () => {
  it('describes a discussion with its author, counts and comments', () => {
    const d = threadJsonLd({ thread: thread(), boardSlug: 'campus-buzz', replies: [reply(1, 5), reply(2, -3)] });
    expect(d).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'DiscussionForumPosting',
      headline: 'Is the library open on Sunday?',
      text: 'Asking for end sems.',
      url: `${SITE_URL}/b/campus-buzz/7`,
      datePublished: '2026-11-01T09:00:00Z',
      author: { '@type': 'Person', name: 'Priya', url: `${SITE_URL}/u/priya.s` },
    });
    expect(d.interactionStatistic).toEqual([
      { '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: 3 },
      { '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: 12 },
    ]);
    expect(d.comment).toEqual([
      {
        '@type': 'Comment',
        text: 'Reply 1',
        datePublished: '2026-11-02T10:00:00Z',
        author: expect.objectContaining({ name: '@r1' }),
        upvoteCount: 5,
      },
      expect.objectContaining({ upvoteCount: 0 }),
    ]);
    expect(d).not.toHaveProperty('dateModified');
  });

  it('leaves out deleted replies and names deleted or society authors without a profile link', () => {
    const d = threadJsonLd({
      thread: thread({ author: DELETED_PERSON, edited_at: '2026-11-03T00:00:00Z' }),
      boardSlug: 'b',
      replies: [
        reply(1, 1, { deleted_at: '2026-11-02T11:00:00Z' }),
        reply(2, 1, { society: { id: 's', slug: 'ieee', name: 'IEEE DTU', short_name: null, icon: 'x', tint: 'accent', verified: true } }),
      ],
    });
    expect(d.author).toEqual({ '@type': 'Person', name: '[deleted user]' });
    expect(d.dateModified).toBe('2026-11-03T00:00:00Z');
    expect(d.comment).toEqual([
      expect.objectContaining({ author: { '@type': 'Organization', name: 'IEEE DTU', url: `${SITE_URL}/societies` } }),
    ]);
  });

  it('has no comment list for a thread without replies', () => {
    expect(threadJsonLd({ thread: thread(), boardSlug: 'b', replies: [] })).not.toHaveProperty('comment');
  });

  it('makes a question a QAPage with its accepted answer apart from the rest', () => {
    const d = threadJsonLd({
      thread: thread({ kind: 'question', accepted_reply_id: 2 }),
      boardSlug: 'b',
      replies: [reply(2, 1), reply(1, 9), reply(3, 0)],
    });
    expect(d['@type']).toBe('QAPage');
    const q = d.mainEntity as Record<string, unknown>;
    expect(q).toMatchObject({ '@type': 'Question', name: 'Is the library open on Sunday?', answerCount: 3, upvoteCount: 12 });
    expect(q.acceptedAnswer).toMatchObject({ '@type': 'Answer', text: 'Reply 2' });
    expect((q.suggestedAnswer as { text: string }[]).map((a) => a.text)).toEqual(['Reply 1', 'Reply 3']);
  });

  it('gives an unanswered question no answers', () => {
    const q = threadJsonLd({ thread: thread({ kind: 'question' }), boardSlug: 'b', replies: [] }).mainEntity as Record<string, unknown>;
    expect(q).not.toHaveProperty('acceptedAnswer');
    expect(q).not.toHaveProperty('suggestedAnswer');
  });

  it('lists at most twenty replies', () => {
    const many = Array.from({ length: 30 }, (_, i) => reply(i + 1, 0));
    expect(threadJsonLd({ thread: thread(), boardSlug: 'b', replies: many }).comment).toHaveLength(20);
  });
});

describe('articleJsonLd', () => {
  const article = {
    slug: 'the-week-before-end-sems',
    title: 'The week before end sems',
    dek: 'What seniors wish they had known.',
    body: '# Plan\nSleep.',
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    starter: person('segfault_sneha'),
    cover: null,
  };

  it('describes a guide as an Article published by DTour', () => {
    expect(articleJsonLd(article)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'The week before end sems',
      description: 'What seniors wish they had known.',
      url: `${SITE_URL}/wiki/the-week-before-end-sems`,
      datePublished: '2026-10-01T00:00:00Z',
      dateModified: '2026-11-01T00:00:00Z',
      author: { '@type': 'Person', name: '@segfault_sneha', url: `${SITE_URL}/u/segfault_sneha` },
      publisher: { '@type': 'Organization', name: 'DTour', url: SITE_URL },
    });
  });

  it('falls back to the body for the description and includes a cover', () => {
    const d = articleJsonLd({ ...article, dek: null, starter: null, cover: 'https://x/cover.jpg' });
    expect(d.description).toBe('Plan Sleep.');
    expect(d.image).toEqual(['https://x/cover.jpg']);
    expect(d.author).toEqual({ '@type': 'Person', name: '[deleted user]' });
  });
});

describe('jsonLdScript', () => {
  it('cannot be closed early by text in a post', () => {
    const text = `</script><script>alert(1)</script> ${String.fromCharCode(0x2028)}`;
    const out = jsonLdScript({ text });
    expect(out).not.toContain('</script');
    expect(out).not.toContain(String.fromCharCode(0x2028));
    expect(JSON.parse(out)).toEqual({ text });
  });
});
