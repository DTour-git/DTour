'use client';

import { useRef, useState } from 'react';
import { compact, isRateLimited, n, setHeart, setRsvp, setTeamRequest, failedBecause } from '@dtour/shared';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { Icon } from './Icon';
import { useShell } from './shell/Shell';

/** RSVP with an optimistic count ("140 going" → "141 going"). */
export function Rsvp({
  postId,
  going,
  count,
  word,
  featured,
  label = "I'm going",
}: {
  postId: number;
  going: boolean;
  count: number;
  word: string;
  featured?: boolean;
  label?: string;
}) {
  const { toast, requireMe } = useShell();
  const [g, setG] = useState(going);
  const [c, setC] = useState(count);
  const saving = useRef(false); // one write at a time, so replies can't arrive out of order
  const toggle = async () => {
    if (saving.current || !requireMe()) return;
    saving.current = true;
    setG(!g);
    setC(c + (g ? -1 : 1));
    try {
      await setRsvp(supabaseBrowser(), postId, !g);
    } catch (e) {
      setG(g);
      setC(c);
      toast(failedBecause(g ? 'cancel your RSVP' : 'RSVP', e));
    } finally {
      saving.current = false;
    }
  };
  return (
    <>
      <span>
        {n(c)} {word}
      </span>
      <button
        className={`btn ${featured ? 'btn-secondary' : g ? 'btn-primary' : 'btn-secondary'}`}
        style={{ marginLeft: 'auto' }}
        onClick={toggle}
        aria-pressed={g}
      >
        {g ? 'Going ✓' : label}
      </button>
    </>
  );
}

export function AskToJoin({ teamId, requested, primary }: { teamId: number; requested: boolean; primary?: boolean }) {
  const { toast, requireMe } = useShell();
  const [r, setR] = useState(requested);
  const saving = useRef(false);
  const toggle = async () => {
    if (saving.current || !requireMe()) return;
    saving.current = true;
    setR(!r);
    try {
      await setTeamRequest(supabaseBrowser(), teamId, !r);
      if (!r) toast('Request sent to the team.');
    } catch (e) {
      setR(r);
      // A rate limit or a suspension is its own sentence; anything else says what didn't happen.
      toast(isRateLimited(e) ? (e as Error).message : failedBecause(r ? 'withdraw your request' : 'send your request', e));
    } finally {
      saving.current = false;
    }
  };
  return (
    <button
      className={`btn ${primary || r ? 'btn-primary' : 'btn-secondary'}`}
      style={{ marginLeft: 'auto' }}
      onClick={toggle}
      aria-pressed={r}
    >
      {r ? 'Requested ✓' : 'Ask to join'}
    </button>
  );
}

export function Heart({ placeId, hearted, count, size = 16 }: { placeId: number; hearted: boolean; count: number; size?: number }) {
  const { requireMe, toast } = useShell();
  const [h, setH] = useState(hearted);
  const [c, setC] = useState(count);
  const saving = useRef(false);
  const toggle = async () => {
    if (saving.current || !requireMe()) return;
    saving.current = true;
    setH(!h);
    setC(c + (h ? -1 : 1));
    try {
      await setHeart(supabaseBrowser(), placeId, !h);
    } catch (e) {
      setH(h);
      setC(c);
      toast(failedBecause('save your heart', e));
    } finally {
      saving.current = false;
    }
  };
  return (
    <button
      onClick={toggle}
      aria-pressed={h}
      aria-label="Heart"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        color: 'var(--color-accent-700)',
        background: 'none',
        border: 0,
        padding: 0,
        cursor: 'pointer',
        font: 'inherit',
      }}
    >
      <Icon name="heart" size={size} weight={h ? 'fill' : 'duotone'} />
      {compact(c)}
    </button>
  );
}
