import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { FEED_MAX, PAGE_SIZE, compact, n, type FeedTab, type Tone } from '@dtour/shared';
import { currentUser } from '@/lib/supabase-server';
import { boardPage } from '@/lib/page-data';
import { NOT_FOUND, canonical } from '@/lib/seo';
import { CmykNum, H6, TONE_CSS, pad2 } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { ThreadRow } from '@/components/ThreadRow';
import { OnlineCount, PresenceBoard } from '@/components/shell/Shell';
import { JoinBoard } from '@/components/thread/ThreadActions';
import { boardHref, canonicalSegment, withQuery } from '@/lib/routes';

const TABS: [FeedTab, string][] = [
  ['hot', 'Hot'],
  ['new', 'New'],
  ['top', 'Top this week'],
];

type Search = { tab?: string; n?: string };

/** The feed tab and how many threads to show, from the query string. */
function feed({ tab: raw, n: rawN }: Search) {
  const limit = Math.min(Math.max(Number(rawN) || PAGE_SIZE, PAGE_SIZE), FEED_MAX);
  const tab = (TABS.find(([k]) => k === raw)?.[0] ?? 'hot') as FeedTab;
  return { tab, limit };
}

export async function generateMetadata({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { tab, limit } = feed(sp);
  const d = await boardPage(slug, tab, limit);
  if (!d) return NOT_FOUND;
  const name = d.board.name;
  return {
    title: `${name} · Boards`,
    description: d.board.description || `Threads in ${name}, a board on DTour for DTU students.`,
    ...canonical(`/b/${d.board.slug}`),
  };
}

export default async function BoardPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  if (canonicalSegment(slug) !== slug) redirect(withQuery(`/b/${canonicalSegment(slug)}`, sp)); // stored lowercase
  const { tab, limit } = feed(sp);
  const [{ me }, d] = await Promise.all([currentUser(), boardPage(slug, tab, limit)]);
  if (!d) notFound();
  if (d.board.link_screen) redirect(boardHref(d.board));
  const t = TONE_CSS[d.category.tone as Tone];

  return (
    <div className="px" style={{ paddingTop: 28 }}>
      <PresenceBoard slug={slug} />
      <div style={{ fontSize: 13, color: 'var(--color-neutral-700)' }}>
        <Link href="/boards">Boards</Link>
        {d.path.slice(0, -1).map((b) => (
          <span key={b.id}>
            {' '}
            / <Link href={`/b/${b.slug}`}>{b.short_name ?? b.name}</Link>
          </span>
        ))}
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: 18,
          borderBottom: `3px solid ${t.main}`,
          paddingBottom: 10,
          marginTop: 18,
          flexWrap: 'wrap',
        }}
      >
        <CmykNum size={64} tracking="0">
          {pad2(d.category.id)}
        </CmykNum>
        <div style={{ paddingBottom: 4 }}>
          <h1 style={{ margin: 0, fontSize: 40, letterSpacing: '-.025em', color: t.heading }}>{d.board.name}</h1>
          {d.board.description && <div style={{ fontSize: 15, color: 'var(--color-neutral-700)' }}>{d.board.description}</div>}
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 28, paddingBottom: 6, alignItems: 'flex-end' }}>
          <div>
            <div style={{ font: '600 24px/1 var(--font-heading)' }}>{n(d.board.thread_count)}</div>
            <div style={{ fontSize: 13, color: 'var(--color-neutral-700)', marginTop: 4 }}>threads</div>
          </div>
          <div>
            <div style={{ font: '600 24px/1 var(--font-heading)' }}>{compact(d.board.post_count)}</div>
            <div style={{ fontSize: 13, color: 'var(--color-neutral-700)', marginTop: 4 }}>posts</div>
          </div>
          <Link href={`/new?board=${d.board.slug}`} className="btn btn-primary" style={{ color: 'var(--color-bg)' }}>
            <Icon name="pencil-simple-line" size={17} />
            Post here
          </Link>
        </div>
      </div>

      <div className="grid-side" style={{ marginTop: 22 }}>
        <div>
          <div style={{ display: 'flex', gap: 20, font: '600 15px var(--font-heading)' }}>
            {TABS.map(([k, l]) => (
              <Link
                key={k}
                href={k === 'hot' ? '?' : `?tab=${k}`}
                scroll={false}
                style={{
                  paddingBottom: 3,
                  borderBottom: k === tab ? '2px solid var(--color-accent)' : '2px solid transparent',
                  color: k === tab ? 'var(--color-text)' : 'var(--color-neutral-700)',
                }}
              >
                {l}
              </Link>
            ))}
          </div>
          <div style={{ marginTop: 8 }}>
            {d.threads.map((th) => (
              <ThreadRow key={th.id} t={th} showBoard={th.board.id !== d.board.id} />
            ))}
            {d.hasMore && limit < FEED_MAX && (
              <Link
                href={`/b/${slug}?${tab !== 'hot' ? `tab=${tab}&` : ''}n=${limit + PAGE_SIZE}`}
                scroll={false}
                className="btn btn-secondary"
                style={{ alignSelf: 'center', margin: '24px auto 0', display: 'flex', width: 'fit-content', color: 'var(--color-text)' }}
              >
                Load more threads
              </Link>
            )}
            {/* The list stops at FEED_MAX: a link past it would load the same page again. */}
            {d.hasMore && limit >= FEED_MAX && (
              <div style={{ padding: '24px 0 0', textAlign: 'center', color: 'var(--color-neutral-700)', fontStyle: 'italic' }}>
                That’s as far back as this list goes. Search to find older threads.
              </div>
            )}
            {!d.threads.length && (
              <div style={{ padding: '30px 0', color: 'var(--color-neutral-700)', fontStyle: 'italic' }}>
                No threads yet. <Link href={`/new?board=${d.board.slug}`}>Start the first one →</Link>
              </div>
            )}
          </div>
        </div>
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
          <div>
            <H6 style={{ marginBottom: 10 }}>About this board</H6>
            <div style={{ fontSize: 13.5, color: 'var(--color-neutral-700)' }}>
              {n(d.board.member_count)} members · <OnlineCount board={slug} /> online
            </div>
            <JoinBoard boardId={d.board.id} joined={!!me && d.joined} />
          </div>
          {d.children.length > 0 && (
            <div>
              <H6>Sub-boards</H6>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 15 }}>
                {d.children.map((c) => (
                  <Link key={c.id} href={`/b/${c.slug}`}>
                    {c.short_name ?? c.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
          {d.board.rules.length > 0 && (
            <div>
              <H6>Board rules</H6>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  fontSize: 14,
                  lineHeight: 1.45,
                  color: 'var(--color-neutral-800)',
                }}
              >
                {d.board.rules.map((r, i) => (
                  <div key={i}>
                    {i + 1}. {r}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
