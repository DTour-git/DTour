// schema.org structured data (JSON-LD) for threads and wiki guides, so search engines can show a
// thread as a discussion or a Q&A result and a guide as an article. Pure: the pages pass in what
// they already loaded. See https://developers.google.com/search/docs/appearance/structured-data.
import { DELETED_PERSON, type PersonLite, type ReplyNode, type SocietyLite } from '@dtour/shared';
import { OPEN_GRAPH, SITE_URL, preview } from './seo';

type Json = { [key: string]: unknown };

/** Longest body text we put in the data: the whole post for nearly everything, without shipping a huge page twice. */
const TEXT_MAX = 5000;
/** Answers or comments listed per thread. The page shows the rest; this is a summary for search. */
const REPLIES_MAX = 20;

const text = (md: string) => preview(md, TEXT_MAX) ?? '';

/** The person (or society) who wrote something. A deleted account has no profile page to link. */
function who(author: PersonLite | null, society?: SocietyLite | null): Json {
  if (society) return { '@type': 'Organization', name: society.name, url: `${SITE_URL}/societies` };
  if (!author || author.id === DELETED_PERSON.id) return { '@type': 'Person', name: DELETED_PERSON.handle };
  return { '@type': 'Person', name: author.display_name || `@${author.handle}`, url: `${SITE_URL}/u/${author.handle}` };
}

const upvotes = (score: number) => Math.max(0, score);

export interface ThreadData {
  thread: {
    id: number;
    title: string;
    body: string;
    standfirst: string | null;
    kind: string;
    score: number;
    reply_count: number;
    created_at: string;
    edited_at: string | null;
    accepted_reply_id: number | null;
    author: PersonLite;
    society: SocietyLite | null;
  };
  boardSlug: string;
  /** Top-level replies, best first (sortReplies). */
  replies: ReplyNode[];
}

/** A question becomes a QAPage (with its accepted answer); any other thread a DiscussionForumPosting. */
export function threadJsonLd({ thread: t, boardSlug, replies }: ThreadData): Json {
  const url = `${SITE_URL}/b/${boardSlug}/${t.id}`;
  const shown = replies.filter((r) => !r.deleted_at);
  const reply = (r: ReplyNode, type: 'Answer' | 'Comment'): Json => ({
    '@type': type,
    text: text(r.body),
    datePublished: r.created_at,
    ...(r.edited_at && { dateModified: r.edited_at }),
    author: who(r.author, r.society),
    upvoteCount: upvotes(r.score),
  });

  if (t.kind === 'question') {
    const accepted = shown.find((r) => r.id === t.accepted_reply_id);
    const others = shown.filter((r) => r !== accepted).slice(0, REPLIES_MAX);
    return {
      '@context': 'https://schema.org',
      '@type': 'QAPage',
      mainEntity: {
        '@type': 'Question',
        name: t.title,
        text: text([t.standfirst, t.body].filter(Boolean).join('\n\n')) || t.title,
        dateCreated: t.created_at,
        author: who(t.author, t.society),
        answerCount: t.reply_count,
        upvoteCount: upvotes(t.score),
        url,
        ...(accepted && { acceptedAnswer: reply(accepted, 'Answer') }),
        ...(others.length > 0 && { suggestedAnswer: others.map((r) => reply(r, 'Answer')) }),
      },
    };
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'DiscussionForumPosting',
    headline: t.title,
    text: text([t.standfirst, t.body].filter(Boolean).join('\n\n')),
    url,
    datePublished: t.created_at,
    ...(t.edited_at && { dateModified: t.edited_at }),
    author: who(t.author, t.society),
    interactionStatistic: [
      { '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: t.reply_count },
      { '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: upvotes(t.score) },
    ],
    ...(shown.length > 0 && { comment: shown.slice(0, REPLIES_MAX).map((r) => reply(r, 'Comment')) }),
  };
}

export interface ArticleData {
  slug: string;
  title: string;
  dek: string | null;
  body: string;
  created_at: string;
  updated_at: string;
  starter: PersonLite | null;
  /** Public URL of the cover image, if the guide has one. */
  cover: string | null;
}

/** A wiki guide as an Article, written by its starter and published by DTour. */
export function articleJsonLd(a: ArticleData): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    description: a.dek || preview(a.body),
    url: `${SITE_URL}/wiki/${a.slug}`,
    datePublished: a.created_at,
    dateModified: a.updated_at,
    author: who(a.starter),
    publisher: { '@type': 'Organization', name: OPEN_GRAPH.siteName, url: SITE_URL },
    ...(a.cover && { image: [a.cover] }),
  };
}

/** JavaScript's line and paragraph separators, which JSON leaves raw. */
const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);

/**
 * The data as the body of a <script type="application/ld+json">. JSON.stringify leaves "<" alone,
 * so a post containing "</script>" could end the tag early and inject markup: escape it (and the
 * characters JavaScript treats as line breaks) so user text can't break out.
 */
export function jsonLdScript(data: Json): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').split(LS).join('\\u2028').split(PS).join('\\u2029');
}
