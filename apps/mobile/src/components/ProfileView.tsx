import { useState } from 'react';
import { Alert, Platform, Pressable, RefreshControl, ScrollView, Share, TextInput, View, Modal } from 'react-native';
import { useRouter } from 'expo-router';
import {
  agoLong,
  changeHandle,
  colors,
  currentHandle,
  deleteMyAccount,
  exportMyData,
  fonts,
  getDrafts,
  getProfile,
  getSaved,
  n,
  nextHandleChange,
  updateProfile,
  yearLabel,
  flair,
} from '@dtour/shared';
import { HandleHint } from './HandleHint';
import { useHandleCheck } from '@/lib/useHandleCheck';
import { supabase } from '@/lib/supabase';
import { signOut, useAuth, useRequireMe } from '@/lib/auth';
import { useData } from '@/lib/useData';
import { appRoute } from '@/lib/routes';
import { pushSupported, registerPush } from '@/lib/push';
import { T, Kicker } from './T';
import { Icon } from './Icon';
import { AppBar, Avatar, CmykNum, IconBtn, PrimaryBtn, Screen, Tag, rowRule, LoadError, NotFound } from './ui';

const ACT_ICON: Record<string, string> = {
  accepted: 'check-circle',
  upload: 'file-pdf',
  thread: 'chat-circle',
  wiki_edit: 'pencil-simple-line',
  team: 'users-three',
  reply: 'chat-circle',
};
const ACT_SHORT: Record<string, string> = {
  accepted: 'Accepted answer',
  upload: 'Uploaded',
  wiki_edit: 'Edited wiki',
  team: 'Joined team',
};

export function ProfileView({ handle, isTab }: { handle: string; isTab?: boolean }) {
  const router = useRouter();
  const { profile: me, refreshProfile } = useAuth();
  const requireMe = useRequireMe();
  const [moving, setMoving] = useState(false); // an old handle is redirecting: don't flash "not found"
  const { data, refreshing, refresh, reload, error, loaded } = useData(async () => {
    const p = await getProfile(supabase, handle);
    if (!p && !isTab) {
      // A recently changed handle: open the new profile instead.
      const moved = await currentHandle(supabase, handle);
      if (moved) {
        setMoving(true);
        router.replace(`/u/${moved}`);
        return null;
      }
    }
    const mine = p && me?.id === p.profile.id;
    const [saved, drafts] = mine ? await Promise.all([getSaved(supabase, p.profile.id), getDrafts(supabase)]) : [[], []];
    return p && { ...p, saved, drafts };
  }, [handle]);
  const [tab, setTab] = useState<'activity' | 'threads' | 'saved' | 'library' | 'drafts'>('activity');
  const [editing, setEditing] = useState(false);
  if (!data)
    return (
      <Screen>
        {!isTab && <AppBar />}
        <LoadError error={error} onRetry={reload} />
        {loaded && !error && !moving && <NotFound>No one on DTour has this handle.</NotFound>}
      </Screen>
    );
  const p = data.profile;
  const mine = me?.id === p.id;
  const f = flair(p.branch_code, p.grad_year);
  const yl = yearLabel(p.semester);

  // Android shows at most three alert buttons, so data and deletion live one step down.
  const account = () =>
    Alert.alert(
      'Your data',
      'Download your profile, threads, replies, votes and any suspensions, or delete your account.',
      [
        {
          text: 'Download my data',
          onPress: async () => {
            try {
              await Share.share({ message: await exportMyData(supabase), title: 'My DTour data' });
            } catch (error) {
              Alert.alert('Could not export', (error as Error).message);
            }
          },
        },
        { text: 'Delete account', style: 'destructive', onPress: confirmDelete },
        { text: 'Cancel', style: 'cancel' },
      ],
      { cancelable: true },
    );
  const confirmDelete = () =>
    Alert.alert(
      'Delete your account?',
      'This cannot be undone. Removed: your profile, handle, karma, badges, votes, saves, drafts, notifications, team memberships and phone alerts, and any images you uploaded that nothing on DTour still shows. Stays: your threads, replies, Lounge messages and wiki edits, shown as "[deleted user]", the images that posts, guides, places and society posts still show, and your library uploads. If you’re suspended, the suspension is kept with your email address and applies again if you sign up with it.',
      [
        { text: 'Keep my account', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteMyAccount(supabase);
              await signOut({ scope: 'local' });
              router.replace('/');
            } catch (error) {
              Alert.alert('Could not delete account', (error as Error).message);
            }
          },
        },
      ],
    );

  const settings = () =>
    Alert.alert(
      'Settings',
      'Signed in with your DTU account.',
      [
        ...(Platform.OS === 'ios' ? [{ text: 'Cancel', style: 'cancel' as const }] : []),
        {
          text: 'Enable phone alerts',
          onPress: async () => {
            try {
              if (!me) return;
              if (!pushSupported) {
                Alert.alert(
                  'Not available in Expo Go',
                  'Phone alerts work in the installed DTour app. In-app notifications still work here.',
                );
                return;
              }
              const enabled = await registerPush(true);
              Alert.alert(
                enabled ? 'Phone alerts enabled' : 'Permission not granted',
                enabled ? 'You will receive DTour updates on this device.' : 'You can allow notifications in your phone settings.',
              );
            } catch (error) {
              Alert.alert('Could not enable alerts', (error as Error).message);
            }
          },
        },
        { text: 'Download or delete my data…', onPress: account },
        { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
      ],
      { cancelable: true },
    );

  return (
    <Screen>
      {isTab ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8 }}>
          <T size={17} w={600}>
            @{p.handle}
          </T>
          <View style={{ marginLeft: 'auto', flexDirection: 'row' }}>
            {(me?.role === 'moderator' || me?.role === 'admin') && (
              <IconBtn name="shield-check" label="Moderation queue" onPress={() => router.push(appRoute('/mod'))} />
            )}
            <IconBtn name="pencil-simple-line" label="Edit profile" onPress={() => requireMe() && setEditing(true)} />
            <IconBtn name="gear-six" label="Settings" onPress={settings} />
          </View>
        </View>
      ) : (
        <AppBar
          title={`@${p.handle}`}
          right={
            mine ? <IconBtn name="pencil-simple-line" label="Edit profile" onPress={() => requireMe() && setEditing(true)} /> : undefined
          }
        />
      )}
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 }}>
          <Avatar person={p} size={76} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {f && <Tag>{f}</Tag>}
              {yl && <Tag tone="accent">{yl}</Tag>}
            </View>
            {p.bio ? (
              <T size={14.5} i lh={1.4} color={colors.neutral800} style={{ marginTop: 8 }}>
                {p.bio}
              </T>
            ) : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 22 }}>
          <CmykNum size={52} tracking={-0.03}>
            {n(p.karma)}
          </CmykNum>
          <T size={12.5} color={colors.neutral700} lh={1.3} style={{ paddingBottom: 4 }}>
            karma{'\n'}
            <T size={12.5} w={600} color={colors.accent700}>
              {data.karmaWeek >= 0 ? '+' : ''}
              {data.karmaWeek} this week
            </T>
          </T>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 18 }}>
          {(
            [
              [p.thread_count, 'threads'],
              [p.reply_count, 'replies'],
              [p.accepted_count, 'accepted'],
              [p.upload_count, 'uploads'],
            ] as const
          ).map(([v, l]) => (
            <View key={l} style={{ flex: 1 }}>
              <T size={21} w={600}>
                {n(v)}
              </T>
              <T size={12} color={colors.neutral700}>
                {l}
              </T>
            </View>
          ))}
        </View>
        {/* Visitors only see this row when the student has opted in; "Off" tells them nothing. */}
        {(mine || p.open_to_teams) && (
          <Pressable
            accessibilityRole={mine ? 'switch' : 'link'}
            accessibilityLabel={mine ? 'Open to teams' : undefined}
            accessibilityState={mine ? { checked: p.open_to_teams } : undefined}
            onPress={async () => {
              if (mine) {
                if (!requireMe()) return;
                try {
                  await updateProfile(supabase, p.id, { open_to_teams: !p.open_to_teams });
                } catch (error) {
                  Alert.alert('Could not update', (error as Error).message);
                  return;
                }
                reload();
                refreshProfile();
              } else router.push('/teams');
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              marginTop: 18,
              padding: 12,
              paddingHorizontal: 14,
              backgroundColor: colors.surface,
              borderRadius: 2,
            }}
          >
            <Icon name="hand-waving" size={20} color={colors.accent} />
            <T size={14} style={{ flex: 1 }} numberOfLines={1}>
              <T size={14} w={600}>
                Open to teams
              </T>
              {p.skills.length ? ` · ${p.skills.slice(0, 3).join(', ')}` : ''}
            </T>
            <Tag tone={p.open_to_teams ? 'accent' : 'neutral'}>{p.open_to_teams ? 'On' : 'Off'}</Tag>
          </Pressable>
        )}
        {data.badges.length > 0 && (
          <View style={{ marginTop: 12, padding: 14, backgroundColor: colors.surface, borderRadius: 2 }}>
            <T size={14} w={600}>
              Badges
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 }}>
              {data.badges.map((b) => (
                <View key={b.id} style={{ width: 72, alignItems: 'center', gap: 4 }}>
                  <Icon
                    name={b.icon}
                    size={30}
                    color={b.tone === 'accent2' ? colors.accent2 : b.tone === 'neutral' ? colors.neutral700 : colors.accent}
                  />
                  <T size={12.5} align="center">
                    {b.label}
                  </T>
                </View>
              ))}
            </View>
          </View>
        )}
        <ScrollView
          horizontal
          accessibilityRole="tablist"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 20, marginTop: 22, borderBottomWidth: 1, borderBottomColor: colors.divider }}
        >
          {(['activity', 'threads', ...(mine ? ['saved', 'drafts'] : []), 'library'] as const).map((k) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === k }}
              key={k}
              onPress={() => setTab(k as typeof tab)}
              style={{
                paddingBottom: 8,
                marginBottom: -1,
                borderBottomWidth: 2,
                borderBottomColor: tab === k ? colors.accent : 'transparent',
                minHeight: 32,
              }}
            >
              <T size={14.5} w={600} color={tab === k ? colors.text : colors.neutral700}>
                {k[0].toUpperCase() + k.slice(1)}
              </T>
            </Pressable>
          ))}
        </ScrollView>
        {tab === 'activity' &&
          data.activities.map((a) => (
            <Pressable
              accessibilityRole="link"
              key={a.id}
              onPress={() => router.push(appRoute(a.route))}
              style={[{ flexDirection: 'row', gap: 12, paddingVertical: 14 }, rowRule]}
            >
              <Icon name={ACT_ICON[a.kind] ?? 'chat-circle'} size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Kicker color={colors.neutral700}>
                  {a.kind === 'thread'
                    ? a.kicker
                    : a.kind === 'upload'
                      ? a.kicker.replace('Uploaded to Library', 'Uploaded')
                      : (ACT_SHORT[a.kind] ?? a.kicker)}
                </Kicker>
                <T size={16} w={600} lh={1.3} style={{ marginTop: 3 }}>
                  {a.title}
                </T>
                <T size={12.5} color={colors.neutral700} style={{ marginTop: 2 }}>
                  {agoLong(a.created_at)}
                  {a.meta ? ` · ${a.meta}` : ''}
                </T>
              </View>
            </Pressable>
          ))}
        {(tab === 'threads' ? data.threads : tab === 'saved' ? data.saved : []).map((t) => (
          <Pressable
            accessibilityRole="link"
            key={t.id}
            onPress={() => router.push(`/thread/${t.id}`)}
            style={[{ paddingVertical: 14 }, rowRule]}
          >
            <T size={16} w={600} lh={1.3}>
              {t.title}
            </T>
            <T size={12.5} color={colors.neutral700} style={{ marginTop: 3 }}>
              {n(t.score)} votes · {n(t.reply_count)} replies · {agoLong(t.created_at)}
            </T>
          </Pressable>
        ))}
        {tab === 'library' &&
          data.uploads.map((u) => (
            <Pressable
              accessibilityRole="link"
              key={u.id}
              onPress={() => router.push(`/library/${u.subject_code}`)}
              style={[{ flexDirection: 'row', gap: 12, paddingVertical: 14 }, rowRule]}
            >
              <Icon name={u.kind === 'pyq' ? 'file-pdf' : 'file-text'} size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <T size={16} w={600} lh={1.3}>
                  {u.title}
                </T>
                <T size={12.5} color={colors.neutral700}>
                  {u.subject_code} · {n(u.downloads)} downloads
                </T>
              </View>
            </Pressable>
          ))}
        {tab === 'drafts' &&
          data.drafts.map((draft) => (
            <Pressable
              accessibilityRole="link"
              key={draft.id}
              onPress={() => router.push({ pathname: '/new', params: { draft: draft.id } })}
              style={[{ paddingVertical: 14 }, rowRule]}
            >
              <T size={16} w={600}>
                {draft.title || 'Untitled draft'}
              </T>
              <T size={12.5} color={colors.neutral700}>
                {draft.kind} · saved {agoLong(draft.updated_at)}
              </T>
            </Pressable>
          ))}
      </ScrollView>
      {editing && (
        <EditProfile
          profile={p}
          onClose={async (newHandle) => {
            setEditing(false);
            await refreshProfile();
            // On the You tab the new handle arrives with the refreshed profile and reloads by itself.
            if (newHandle) {
              if (!isTab) router.replace(`/u/${newHandle}`);
            } else reload();
          }}
        />
      )}
    </Screen>
  );
}

function EditProfile({
  profile,
  onClose,
}: {
  profile: {
    id: string;
    handle: string;
    onboarded: boolean;
    handle_changed_at: string | null;
    bio: string | null;
    hostel: string | null;
    skills: string[];
    semester: number | null;
  };
  onClose: (newHandle?: string) => void;
}) {
  const [handle, setHandle] = useState(profile.handle);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [hostel, setHostel] = useState(profile.hostel ?? '');
  const [skills, setSkills] = useState(profile.skills.join(', '));
  const [sem, setSem] = useState(String(profile.semester ?? ''));
  const check = useHandleCheck(handle, profile.handle);
  const locked = nextHandleChange(profile);
  const next = check.handle;
  const changed = next !== profile.handle;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (changed) await changeHandle(supabase, profile.id, next);
      await updateProfile(supabase, profile.id, {
        bio: bio || null,
        hostel: hostel || null,
        skills: skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        semester: Number(sem) || null,
      });
      onClose(changed ? next : undefined);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const input = {
    height: 44,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    borderRadius: 2,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  } as const;
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose()}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 20, gap: 12 }}>
        <T size={23} w={600}>
          Edit profile
        </T>
        <View style={[input, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
          <T size={16} w={600} color={colors.neutral600}>
            @
          </T>
          <TextInput
            value={handle}
            onChangeText={(v) => setHandle(v.toLowerCase())}
            maxLength={24}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Handle"
            editable={!locked}
            style={{ flex: 1, height: 44, fontFamily: fonts.regular, fontSize: 15, color: locked ? colors.neutral700 : colors.text }}
          />
        </View>
        {locked ? (
          <T size={12.5} color={colors.neutral700}>
            You can change your handle again on {locked.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.
          </T>
        ) : (
          <>
            <HandleHint check={check} />
            {changed ? (
              <T size={12.5} color={colors.neutral700}>
                Posts that mention @{profile.handle} will update to @{next || '…'}, and old links to your profile keep working for 30 days.
                You can change it again after 7 days.
              </T>
            ) : null}
          </>
        )}
        <TextInput
          style={[input, { height: 80, paddingTop: 12 }]}
          multiline
          value={bio}
          onChangeText={setBio}
          placeholder="Bio"
          accessibilityLabel="Bio"
          placeholderTextColor={colors.neutral700}
        />
        <TextInput
          style={input}
          value={hostel}
          onChangeText={setHostel}
          placeholder="Hostel"
          accessibilityLabel="Hostel"
          placeholderTextColor={colors.neutral700}
        />
        <TextInput
          style={input}
          value={skills}
          onChangeText={setSkills}
          placeholder="Skills, comma separated"
          accessibilityLabel="Skills, comma separated"
          placeholderTextColor={colors.neutral700}
        />
        <TextInput
          style={input}
          value={sem}
          onChangeText={setSem}
          keyboardType="number-pad"
          placeholder="Semester (1–8)"
          accessibilityLabel="Semester (1–8)"
          placeholderTextColor={colors.neutral700}
        />
        {error ? (
          <T size={13.5} color={colors.accent2_700}>
            {error}
          </T>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
          <PrimaryBtn label="Cancel" secondary onPress={() => onClose()} style={{ flex: 1 }} />
          <PrimaryBtn label="Save" onPress={save} disabled={busy || !check.ok} style={{ flex: 1 }} />
        </View>
      </View>
    </Modal>
  );
}
