import { useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, getSocietyBoard, n, POST_KIND_LABEL, postKindTone, setRsvp } from '@dtour/shared';
import { supabase } from '@/lib/supabase';
import { useMe, useRequireMe } from '@/lib/auth';
import { useData } from '@/lib/useData';
import { openUserLink } from '@/lib/links';
import { T, Kicker } from '@/components/T';
import { MySocieties } from '@/components/MySocieties';
import { AppBar, Halftone, IconBtn, Pill, PillRow, PrimaryBtn, Screen, Seal, rowRule, LoadError } from '@/components/ui';

const FILTERS: [string | null, string, 'accent' | 'accent2' | undefined][] = [
  [null, 'All', undefined],
  ['event', 'Events', 'accent2'],
  ['recruiting', 'Recruiting', 'accent2'],
  ['workshop', 'Workshops', 'accent'],
  ['talk', 'Talks', 'accent'],
];

export default function Societies() {
  const router = useRouter();
  const me = useMe();
  const requireMe = useRequireMe();
  const [kind, setKind] = useState<string | null>(null);
  const { data, setData, refreshing, refresh, error, reload } = useData(() => getSocietyBoard(supabase, me?.id ?? null, kind), [kind]);

  const rsvp = async (id: number) => {
    if (!data || !requireMe()) return;
    const going = data.myRsvps.has(id);
    const mine = new Set(data.myRsvps);
    if (going) mine.delete(id);
    else mine.add(id);
    setData({
      ...data,
      myRsvps: mine,
      posts: data.posts.map((p) => (p.id === id ? { ...p, rsvp_count: p.rsvp_count + (going ? -1 : 1) } : p)),
    });
    await setRsvp(supabase, id, !going).catch((e) => {
      refresh();
      Alert.alert('Could not update your RSVP', (e as Error).message);
    });
  };

  return (
    <Screen>
      <AppBar
        title="Society board"
        subtitle={`${data?.verifiedCount ?? ''} verified societies`}
        right={
          <IconBtn
            name="megaphone"
            color={colors.accent}
            label="Promote an event"
            onPress={() => router.push({ pathname: '/new', params: { type: 'event' } })}
          />
        }
      />
      <PillRow>
        {FILTERS.map(([k, l, t]) => (
          <Pill key={l} label={l} tone={t ?? 'surface'} active={kind === k} onPress={() => setKind(k)} />
        ))}
      </PillRow>
      <LoadError error={error} onRetry={reload} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      >
        {me && <MySocieties myId={me.id} showError={!error} />}
        {data?.posts.map((p) => {
          const going = data.myRsvps.has(p.id);
          const kick = `${POST_KIND_LABEL[p.kind]} · ${p.when_label}${p.where_label && p.kind !== 'event' ? ` · ${p.where_label}` : ''}`;
          if (p.featured)
            return (
              <View key={p.id} style={{ marginTop: 16, padding: 18, backgroundColor: colors.accent2_100, borderRadius: 2 }}>
                {(p.poster_path || p.poster_label) && (
                  <Halftone height={150} label={p.poster_label ?? p.title} src={p.poster_path} style={{ marginBottom: 12 }} />
                )}
                <Kicker color={colors.accent2_800}>{kick}</Kicker>
                <T size={24} w={600} lh={1.1} color={colors.accent2_900} style={{ marginVertical: 6 }}>
                  {p.title}
                </T>
                {p.body ? (
                  <T size={14.5} lh={1.5} color={colors.accent2_900}>
                    {p.body}
                  </T>
                ) : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 }}>
                  <T size={12.5} color={colors.accent2_800} style={{ flex: 1 }}>
                    {p.society.name} · {n(p.rsvp_count)} {p.rsvp_word}
                  </T>
                  <PrimaryBtn
                    label={going ? 'Going ✓' : "I'm going"}
                    a11yLabel={`Going to ${p.title}`}
                    selected={going}
                    height={40}
                    onPress={() => rsvp(p.id)}
                  />
                </View>
              </View>
            );
          return (
            <View key={p.id} style={[{ paddingVertical: 18 }, rowRule]}>
              {(p.poster_path || p.poster_label) && (
                <Halftone height={120} label={p.poster_label ?? p.title} src={p.poster_path} style={{ marginBottom: 10 }} />
              )}
              <Kicker color={postKindTone(p.kind) === 'accent2' ? colors.accent2_700 : colors.accent700}>{kick}</Kicker>
              <T size={20} w={600} lh={1.2} style={{ marginVertical: 6 }}>
                {p.title}
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <T size={12.5} color={colors.neutral700}>
                  {p.society.short_name ?? p.society.name}
                </T>
                {p.society.verified && <Seal />}
                <T size={12.5} color={colors.neutral700} style={{ flex: 1 }}>
                  {' '}
                  · {p.kind === 'recruiting' ? (p.meta_note ?? 'open') : `${n(p.rsvp_count)} ${p.rsvp_word}`}
                </T>
                {p.kind === 'recruiting' ? (
                  <PrimaryBtn
                    label="Apply"
                    a11yLabel={`Apply to ${p.society.name}`}
                    secondary
                    height={36}
                    onPress={() =>
                      p.apply_url &&
                      !openUserLink(p.apply_url, { push: (r) => router.push(r), openURL: (u) => Linking.openURL(u) }) &&
                      Alert.alert('Link not opened', 'This application link is not a web address.')
                    }
                  />
                ) : (
                  p.kind !== 'talk' && (
                    <PrimaryBtn
                      label={going ? 'Going ✓' : 'RSVP'}
                      a11yLabel={`RSVP to ${p.title}`}
                      selected={going}
                      secondary={!going}
                      height={36}
                      onPress={() => rsvp(p.id)}
                    />
                  )
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
