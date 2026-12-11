'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  changeHandle,
  deleteMyAccount,
  exportMyData,
  nextHandleChange,
  updateProfile,
  type ProfileRow,
  shortDate,
  githubUser,
  linkedinUser,
} from '@dtour/shared';
import { HandleHint } from './HandleHint';
import { useHandleCheck } from '@/lib/useHandleCheck';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { Icon } from './Icon';
import { useShell } from './shell/Shell';
import { Dialog } from './Manage';

export function OpenToTeams({ profile, editable }: { profile: ProfileRow; editable: boolean }) {
  const router = useRouter();
  const { toast } = useShell();
  const [on, setOn] = useState(profile.open_to_teams);
  const [skills, setSkills] = useState(profile.skills);
  const [draft, setDraft] = useState('');
  // Shows the change at once; if saving fails, puts back what was there and says why.
  const persist = async (patch: Partial<ProfileRow>) => {
    const before = { on, skills };
    try {
      await updateProfile(supabaseBrowser(), profile.id, patch);
      router.refresh();
    } catch (e) {
      if ('open_to_teams' in patch) setOn(before.on);
      if ('skills' in patch) setSkills(before.skills);
      toast((e as Error).message);
    }
  };
  const add = () => {
    const s = draft.trim();
    if (!s || skills.includes(s)) {
      setDraft('');
      return;
    }
    const next = [...skills, s];
    setSkills(next);
    setDraft('');
    persist({ skills: next });
  };
  // Visitors only see this box when the student has opted in; "Off" with an
  // empty skills line tells them nothing.
  if (!editable && !on) return null;
  return (
    <div style={{ background: 'var(--color-surface)', borderRadius: 2, padding: '20px 22px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 className="h4" style={{ margin: 0 }}>
          Open to teams
        </h2>
        {editable ? (
          <button
            className={`tag ${on ? 'tag-accent' : 'tag-neutral'}`}
            style={{ border: 0, cursor: 'pointer', fontFamily: 'var(--font-body)' }}
            aria-label="Open to teams"
            aria-pressed={on}
            onClick={() => {
              setOn(!on);
              persist({ open_to_teams: !on });
            }}
          >
            {on ? 'On' : 'Off'}
          </button>
        ) : (
          <span className={`tag ${on ? 'tag-accent' : 'tag-neutral'}`}>{on ? 'On' : 'Off'}</span>
        )}
      </div>
      {(editable || skills.length > 0) && (
        <div style={{ fontSize: 13.5, color: 'var(--color-neutral-700)', margin: '6px 0 12px' }}>
          Shown on Team Up to people looking for:
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {skills.map((s) =>
          editable ? (
            <button
              key={s}
              className="tag tag-neutral"
              title="Remove"
              aria-label={`Remove ${s}`}
              style={{ border: 0, cursor: 'pointer', fontFamily: 'var(--font-body)' }}
              onClick={() => {
                const next = skills.filter((x) => x !== s);
                setSkills(next);
                persist({ skills: next });
              }}
            >
              {s}
            </button>
          ) : (
            <span key={s} className="tag tag-neutral">
              {s}
            </span>
          ),
        )}
        {editable && (
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            onBlur={add}
            placeholder="+ add skill"
            aria-label="Add a skill"
            className="tag tag-outline"
            style={{ width: 96, background: 'transparent', fontFamily: 'var(--font-body)' }}
          />
        )}
      </div>
    </div>
  );
}

export function ProfileButtons({ profile }: { profile: ProfileRow }) {
  const { toast } = useShell();
  const router = useRouter();
  const [open, setOpen] = useState<'edit' | 'settings' | null>(null);
  const [handle, setHandle] = useState(profile.handle);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const check = useHandleCheck(handle, profile.handle);
  const locked = nextHandleChange(profile);
  const [f, setF] = useState({
    bio: profile.bio ?? '',
    hostel: profile.hostel ?? '',
    github: profile.github ?? '',
    linkedin: profile.linkedin ?? '',
    semester: profile.semester ?? 1,
  });
  const save = async () => {
    setError(null);
    // Pasted profile URLs are fine: keep just the name. Something that isn't one says so instead of vanishing.
    const github = githubUser(f.github);
    const linkedin = linkedinUser(f.linkedin);
    if (f.github.trim() && !github) return setError('That doesn’t look like a GitHub username.');
    if (f.linkedin.trim() && !linkedin) return setError('That doesn’t look like a LinkedIn profile name or link.');
    // A second click while saving would change the handle twice, and the handle can only change so often.
    if (saving) return;
    setSaving(true);
    try {
      const sb = supabaseBrowser();
      const next = check.handle;
      if (next !== profile.handle) await changeHandle(sb, profile.id, next);
      await updateProfile(sb, profile.id, {
        bio: f.bio || null,
        hostel: f.hostel || null,
        github,
        linkedin,
        semester: Number(f.semester),
      });
      setOpen(null);
      toast('Profile updated.');
      if (next !== profile.handle) router.replace(`/u/${next}`);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const closeSettings = () => {
    setOpen(null);
    setConfirmDelete(false);
    setError(null);
  };
  const download = async () => {
    setError(null);
    try {
      const url = URL.createObjectURL(new Blob([await exportMyData(supabaseBrowser())], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'dtour-my-data.json' }).click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const deleteAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      const sb = supabaseBrowser();
      await deleteMyAccount(sb);
      await sb.auth.signOut({ scope: 'local' });
      router.replace('/login');
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}>
      <button className="btn btn-secondary" onClick={() => setOpen('settings')}>
        <Icon name="gear-six" size={17} />
        Settings
      </button>
      <button className="btn btn-primary" onClick={() => setOpen('edit')}>
        <Icon name="pencil-simple-line" size={17} />
        Edit profile
      </button>
      {open && (
        <Dialog
          title={open === 'edit' ? 'Edit profile' : confirmDelete ? 'Delete your account?' : 'Settings'}
          onClose={closeSettings}
          width="min(440px, 100%)"
          zIndex={40}
        >
          {open === 'edit' ? (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ font: '600 17px var(--font-heading)', color: 'var(--color-neutral-600)' }}>@</span>
                <input
                  className="input"
                  aria-label="Handle"
                  value={handle}
                  maxLength={24}
                  autoComplete="off"
                  disabled={!!locked}
                  onChange={(e) => setHandle(e.target.value.toLowerCase())}
                  style={{ flex: 1 }}
                />
              </label>
              {locked ? (
                <div className="dialog-body" style={{ marginTop: -6 }}>
                  You can change your handle again on {shortDate(locked)}.
                </div>
              ) : (
                <>
                  <div style={{ marginTop: -10 }}>
                    <HandleHint check={check} />
                  </div>
                  {check.status !== 'unchanged' && (
                    <div className="dialog-body" style={{ marginTop: -6 }}>
                      Posts that mention @{profile.handle} will update to @{check.handle || '…'}, and old links to your profile keep working
                      for 30 days. You can change it again after 7 days.
                    </div>
                  )}
                </>
              )}
              <textarea
                className="input"
                placeholder="Bio"
                aria-label="Bio"
                value={f.bio}
                maxLength={200}
                onChange={(e) => setF({ ...f, bio: e.target.value })}
                style={{ minHeight: 70 }}
              />
              <input
                className="input"
                placeholder="Hostel — e.g. Hostel H-4"
                aria-label="Hostel"
                value={f.hostel}
                onChange={(e) => setF({ ...f, hostel: e.target.value })}
              />
              <input
                className="input"
                placeholder="GitHub username"
                aria-label="GitHub username"
                value={f.github}
                onChange={(e) => setF({ ...f, github: e.target.value })}
              />
              <input
                className="input"
                placeholder="LinkedIn username"
                aria-label="LinkedIn username"
                value={f.linkedin}
                onChange={(e) => setF({ ...f, linkedin: e.target.value })}
              />
              <select
                className="input"
                aria-label="Semester"
                value={f.semester}
                onChange={(e) => setF({ ...f, semester: Number(e.target.value) })}
              >
                {Array.from({ length: 8 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Semester {i + 1}
                  </option>
                ))}
              </select>
              {error && (
                <div role="alert" style={{ fontSize: 14, color: 'var(--color-accent-2-700)' }}>
                  {error}
                </div>
              )}
              <div className="dialog-actions">
                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    setOpen(null);
                    setError(null);
                    setHandle(profile.handle);
                  }}
                >
                  Cancel
                </button>
                <button className="btn btn-primary" onClick={save} disabled={!check.ok || saving}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </>
          ) : confirmDelete ? (
            <>
              <div className="dialog-body">
                This cannot be undone. <b>Removed:</b> your profile, handle, karma, badges, votes, saves, drafts, notifications, team
                memberships and phone alerts, and any images you uploaded that nothing on DTour still shows.
                <br />
                <b>Stays:</b> your threads, replies, Lounge messages and wiki edits, shown as &ldquo;[deleted user]&rdquo;, the images that
                posts, guides, places and society posts still show, and anything you uploaded to the library. Your handle becomes available
                to others.
                <br />
                <b>If you&rsquo;re suspended:</b> the suspension is kept with your email address, and applies again if you sign up with it.
              </div>
              {error && (
                <div role="alert" style={{ fontSize: 14, color: 'var(--color-accent-2-700)' }}>
                  {error}
                </div>
              )}
              <div className="dialog-actions">
                <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  Keep my account
                </button>
                <button className="btn btn-secondary" onClick={deleteAccount} disabled={busy}>
                  <Icon name="trash" size={17} />
                  Delete account
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="dialog-body">Signed in to DTour with your DTU account.</div>
              {error && (
                <div role="alert" style={{ fontSize: 14, color: 'var(--color-accent-2-700)' }}>
                  {error}
                </div>
              )}
              <div className="dialog-actions" style={{ justifyContent: 'flex-start' }}>
                <button className="btn btn-ghost" onClick={download}>
                  <Icon name="download-simple" size={17} />
                  Download my data
                </button>
                <button className="btn btn-ghost" onClick={() => setConfirmDelete(true)}>
                  <Icon name="trash" size={17} />
                  Delete account
                </button>
              </div>
              <form action="/auth/signout" method="post" className="dialog-actions">
                <button type="button" className="btn btn-ghost" onClick={closeSettings}>
                  Close
                </button>
                <button className="btn btn-secondary">
                  <Icon name="sign-out" size={17} />
                  Sign out
                </button>
              </form>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
