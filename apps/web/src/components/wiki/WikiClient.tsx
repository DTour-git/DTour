'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { deleteWikiTalk, n, postWikiTalk, setWikiFeedback, suggestWikiEdit } from '@dtour/shared';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { useWarnUnsaved } from '@/lib/use-warn-unsaved';
import { Icon } from '../Icon';
import { Markdown } from '../Markdown';
import { useShell } from '../shell/Shell';
import { ReportDialog, linkBtn } from '../Manage';

export function Useful({ articleId, count, mine }: { articleId: number; count: number; mine: boolean | null }) {
  const { requireMe, toast } = useShell();
  const [m, setM] = useState(mine);
  const [c, setC] = useState(count);
  const set = async (useful: boolean) => {
    const me = requireMe();
    if (!me) return;
    const next = m === useful ? null : useful;
    const before = { m, c };
    setC(c + (next === true ? 1 : 0) - (m === true ? 1 : 0));
    setM(next);
    try {
      await setWikiFeedback(supabaseBrowser(), articleId, me.id, next);
    } catch (e) {
      // Put the buttons back as they were, so they don't show feedback that wasn't saved.
      setM(before.m);
      setC(before.c);
      toast((e as Error).message);
    }
  };
  return (
    <>
      <button
        className="vote-btn"
        onClick={() => set(true)}
        aria-pressed={m === true}
        style={{
          alignItems: 'center',
          gap: 6,
          color: 'var(--color-accent-700)',
          fontWeight: 600,
          fontSize: 14,
          fontFamily: 'var(--font-body)',
        }}
      >
        <Icon name="thumbs-up" size={19} weight={m === true ? 'fill' : 'duotone'} />
        {n(c)}
      </button>
      <button className="vote-btn" onClick={() => set(false)} aria-pressed={m === false} aria-label="Not useful">
        <Icon name="thumbs-down" size={19} weight={m === false ? 'fill' : 'duotone'} />
      </button>
    </>
  );
}

export function EditForm({ articleId, body, slug }: { articleId: number; body: string; slug: string }) {
  const { me: viewer, requireMe, toast } = useShell();
  const isMod = viewer?.role === 'moderator' || viewer?.role === 'admin';
  const router = useRouter();
  const [text, setText] = useState(body);
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  useWarnUnsaved(text !== body && !busy);
  const save = async () => {
    const me = requireMe();
    if (!me) return;
    if (!summary.trim()) {
      toast('Add a one-line summary of your edit.');
      return;
    }
    setBusy(true);
    try {
      const live = await suggestWikiEdit(supabaseBrowser(), {
        articleId,
        userId: me.id,
        summary: summary.trim(),
        body: text,
        oldBody: body,
      });
      toast(live ? 'Edit published — you’re credited as an editor.' : 'Sent to the moderators — it goes live once approved.');
      router.push(`/wiki/${slug}`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div>
      {!isMod && (
        <div
          style={{
            fontSize: 14,
            color: 'var(--color-neutral-800)',
            marginBottom: 10,
            padding: '10px 14px',
            background: 'var(--color-accent-100)',
            borderRadius: 2,
          }}
        >
          Edits are checked by a moderator before they go live. You’re credited as an editor once it’s approved.
        </div>
      )}
      <div style={{ fontSize: 14, color: 'var(--color-neutral-700)', marginBottom: 10 }}>
        Markdown: <code>### Heading</code>, <code>**bold**</code>, <code>[link](url)</code>, and{' '}
        <code>&gt; [!senior] &quot;quote&quot; — @handle</code> for a senior’s tip.
      </div>
      {preview ? (
        <div style={{ minHeight: 460, padding: '10px 14px', background: 'var(--color-surface)', borderRadius: 2 }}>
          <Markdown source={text || '*Nothing to preview yet.*'} size={16} />
        </div>
      ) : (
        <textarea
          className="input"
          aria-label="Guide text (Markdown)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ minHeight: 460, font: '400 15px/1.6 ui-monospace, Menlo, monospace' }}
        />
      )}
      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        <input
          className="input"
          placeholder="What did you change? e.g. “added IT lab tips”"
          aria-label="Edit summary"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          style={{ height: 40 }}
        />
        <button className="btn btn-secondary" onClick={() => setPreview(!preview)} style={{ whiteSpace: 'nowrap' }}>
          <Icon name="eye" size={17} />
          {preview ? 'Edit' : 'Preview'}
        </button>
        <button className="btn btn-primary" disabled={busy} onClick={save} style={{ whiteSpace: 'nowrap' }}>
          <Icon name="pencil-simple-line" size={17} />
          {isMod ? 'Publish edit' : 'Submit for review'}
        </button>
      </div>
    </div>
  );
}

export function TalkForm({ articleId }: { articleId: number }) {
  const { requireMe, toast } = useShell();
  const router = useRouter();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  useWarnUnsaved(!!body.trim() && !busy);
  const post = async () => {
    if (busy) return;
    const me = requireMe();
    if (!me || !body.trim()) return;
    setBusy(true);
    try {
      await postWikiTalk(supabaseBrowser(), articleId, me.id, body.trim());
      setBody('');
      router.refresh();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 26 }}>
      <input
        className="input"
        placeholder="Start a discussion about this guide…"
        aria-label="Start a discussion"
        value={body}
        maxLength={2000}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && post()}
        style={{ height: 42 }}
      />
      <button className="btn btn-primary" disabled={busy} onClick={post}>
        Post
      </button>
    </div>
  );
}

/** Delete (your own, or any as a moderator) and Report for one talk post (#55). */
export function TalkActions({ id, authorId }: { id: number; authorId: string }) {
  const { me, requireMe, toast } = useShell();
  const router = useRouter();
  const [reporting, setReporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const mine = me?.id === authorId;
  const moderator = me?.role === 'moderator' || me?.role === 'admin';
  const remove = async () => {
    if (deleting || !confirm(mine ? 'Delete your talk post? This can’t be undone.' : 'Remove this talk post for everyone?')) return;
    setDeleting(true);
    try {
      await deleteWikiTalk(supabaseBrowser(), id);
      toast(mine ? 'Talk post deleted.' : 'Talk post removed.');
      router.refresh();
    } catch (e) {
      toast((e as Error).message);
      setDeleting(false);
    }
  };
  return (
    <span style={{ display: 'inline-flex', gap: 14, marginLeft: 10, fontSize: 13, color: 'var(--color-neutral-700)' }}>
      {(mine || moderator) && (
        <button style={linkBtn} disabled={deleting} onClick={remove}>
          {mine ? 'Delete' : 'Remove'}
        </button>
      )}
      {!mine && (
        <button style={linkBtn} onClick={() => requireMe() && setReporting(true)}>
          Report
        </button>
      )}
      {reporting && <ReportDialog target={{ wikiTalkId: id }} onClose={() => setReporting(false)} />}
    </span>
  );
}
