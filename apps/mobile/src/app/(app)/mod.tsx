import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import {
  DELETED_PERSON,
  REPORT_REASONS,
  agoLong,
  atHandle,
  colors,
  fonts,
  getCampusAdmin,
  getModQueue,
  getOpenReports,
  getSuspensions,
  plain,
  reportedNoun,
  resolveReport,
  reviewArticle,
  reviewRevision,
} from '@dtour/shared';
import { supabase } from '@/lib/supabase';
import { useMe } from '@/lib/auth';
import { useData } from '@/lib/useData';
import { appRoute } from '@/lib/routes';
import { T } from '@/components/T';
import { CampusAdmin } from '@/components/CampusAdmin';
import { SuspendForm, Suspensions } from '@/components/Suspensions';
import { AppBar, PrimaryBtn, Screen, Tag, rowRule, LoadError } from '@/components/ui';

const REASON = Object.fromEntries(REPORT_REASONS);

/** Moderation queue: reported posts, new guides and suggested wiki edits. */
export default function Mod() {
  const me = useMe();
  const router = useRouter();
  const { data, refreshing, refresh, reload, error } = useData(async () => {
    const [queue, reports, campus, suspensions] = await Promise.all([
      getModQueue(supabase),
      getOpenReports(supabase),
      getCampusAdmin(supabase),
      getSuspensions(supabase),
    ]);
    return { ...queue, reports, campus, suspensions };
  });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [suspending, setSuspending] = useState<string | null>(null);
  if (!me) return <Redirect href="/login" />;
  if (me.role !== 'moderator' && me.role !== 'admin') return <Redirect href="/" />;

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
      reload();
    } catch (e) {
      Alert.alert('Could not update', (e as Error).message);
      reload(); // another moderator may have just dealt with it: show the queue as it is now
    } finally {
      setBusy(null);
    }
  };
  const confirmRemove = (key: string, what: string, run: () => Promise<void>) =>
    Alert.alert(`Remove this ${what}?`, 'It disappears for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => act(key, run) },
    ]);
  return (
    <Screen>
      <AppBar title="Moderation" subtitle="Reports, new guides and wiki edits" />
      <LoadError error={error} onRetry={reload} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      >
        <Section title="Reported posts" count={data?.reports.length ?? 0} />
        {data?.reports.map((r) => (
          <View key={r.key} style={[{ paddingVertical: 14 }, rowRule]}>
            <Pressable accessibilityRole="link" onPress={() => router.push(appRoute(r.route))}>
              <T size={16} w={600} color={colors.accent700}>
                {r.title}
              </T>
            </Pressable>
            <T size={12.5} color={colors.neutral700} style={{ marginTop: 2 }}>
              {r.author ? `by @${r.author.handle} · ` : ''}
              {r.count} {r.count === 1 ? 'report' : 'reports'} · first {agoLong(r.first_at)}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {r.reasons.map((x) => (
                <Tag key={x} tone="accent2">
                  {REASON[x] ?? x}
                </Tag>
              ))}
            </View>
            <T size={14.5} lh={1.5} style={{ marginTop: 8, padding: 10, backgroundColor: colors.surface }} numberOfLines={6}>
              {r.body || 'No text'}
            </T>
            {r.details.map((d, i) => (
              <T key={i} size={13.5} i color={colors.neutral800} style={{ marginTop: 6 }}>
                “{d}”
              </T>
            ))}
            {r.author && r.author.handle !== DELETED_PERSON.handle && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: suspending === r.key }}
                onPress={() => setSuspending(suspending === r.key ? null : r.key)}
                style={{ marginTop: 10, alignSelf: 'flex-start' }}
              >
                <T size={13.5} w={600} color={colors.accent}>
                  {suspending === r.key ? 'Cancel' : 'Suspend author'}
                </T>
              </Pressable>
            )}
            {r.author && suspending === r.key && (
              <SuspendForm
                handle={r.author.handle}
                reason={`Reported: ${r.reasons.map((x) => REASON[x] ?? x).join(', ')}`}
                onDone={() => {
                  setSuspending(null);
                  reload();
                }}
              />
            )}
            <Buttons
              busy={busy === r.key}
              no="Keep it up"
              yes={`Remove ${reportedNoun(r.kind)}`}
              onNo={() => act(r.key, () => resolveReport(supabase, r.ids[0], false))}
              onYes={() => confirmRemove(r.key, reportedNoun(r.kind), () => resolveReport(supabase, r.ids[0], true))}
            />
          </View>
        ))}
        {data && !data.reports.length && <Empty>No open reports.</Empty>}

        <Section title="New guides" count={data?.articles.length ?? 0} />
        {data?.articles.map((a) => {
          const k = `a${a.id}`;
          return (
            <View key={a.id} style={[{ paddingVertical: 14 }, rowRule]}>
              <T size={16} w={600}>
                {a.title}
              </T>
              <T size={12.5} color={colors.neutral700} style={{ marginTop: 2 }}>
                by {a.starter ? `@${a.starter.handle}` : '[deleted user]'} · {agoLong(a.created_at)}
              </T>
              <T size={14} lh={1.5} color={colors.neutral800} style={{ marginTop: 6 }} numberOfLines={5}>
                {plain(a.body || '', 400)}
              </T>
              <Note value={notes[k] ?? ''} onChange={(v) => setNotes({ ...notes, [k]: v })} />
              <Buttons
                busy={busy === k}
                no="Reject"
                yes="Approve"
                onNo={() => act(k, () => reviewArticle(supabase, a.id, false, notes[k]))}
                onYes={() => act(k, () => reviewArticle(supabase, a.id, true, notes[k]))}
              />
            </View>
          );
        })}
        {data && !data.articles.length && <Empty>No new guides waiting.</Empty>}

        <Section title="Suggested edits" count={data?.revisions.length ?? 0} />
        {data?.revisions.map((r) => {
          const k = `r${r.id}`;
          return (
            <View key={r.id} style={[{ paddingVertical: 14 }, rowRule]}>
              <Pressable accessibilityRole="link" onPress={() => router.push(appRoute(`/wiki/${r.article.slug}`))}>
                <T size={16} w={600} color={colors.accent700}>
                  {r.article.title}
                </T>
              </Pressable>
              <T size={13.5} style={{ marginTop: 2 }}>
                <T size={13.5} w={600}>
                  {atHandle(r.editor)}
                </T>{' '}
                {r.summary}
              </T>
              <T size={12.5} color={colors.neutral700}>
                {agoLong(r.created_at)}
                {r.delta_words != null ? ` · ${r.delta_words >= 0 ? '+' : '−'}${Math.abs(r.delta_words)} words` : ''}
              </T>
              <T
                size={14}
                lh={1.5}
                color={colors.neutral800}
                style={{ marginTop: 6, padding: 10, backgroundColor: colors.accent100 }}
                numberOfLines={6}
              >
                {plain(r.body ?? '', 400)}
              </T>
              <Note value={notes[k] ?? ''} onChange={(v) => setNotes({ ...notes, [k]: v })} />
              <Buttons
                busy={busy === k}
                no="Reject"
                yes="Approve"
                onNo={() => act(k, () => reviewRevision(supabase, r.id, false, notes[k]))}
                onYes={() => act(k, () => reviewRevision(supabase, r.id, true, notes[k]))}
              />
            </View>
          );
        })}
        {data && !data.revisions.length && <Empty>No edits waiting.</Empty>}

        {data && <Suspensions items={data.suspensions} reload={reload} />}
        {data && <CampusAdmin data={data.campus} isAdmin={me.role === 'admin'} reload={reload} />}
      </ScrollView>
    </Screen>
  );
}

function Note({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder="Note to the author (optional)"
      accessibilityLabel="Note to the author (optional)"
      placeholderTextColor={colors.neutral700}
      style={{
        marginTop: 10,
        height: 40,
        paddingHorizontal: 12,
        backgroundColor: colors.surface,
        borderRadius: 2,
        fontFamily: fonts.regular,
        fontSize: 14,
        color: colors.text,
      }}
    />
  );
}
function Buttons({ busy, no, yes, onNo, onYes }: { busy: boolean; no: string; yes: string; onNo: () => void; onYes: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
      <PrimaryBtn label={no} secondary height={40} disabled={busy} onPress={onNo} style={{ flex: 1 }} />
      <PrimaryBtn label={yes} height={40} disabled={busy} onPress={onYes} style={{ flex: 1 }} />
    </View>
  );
}
function Section({ title, count }: { title: string; count: number }) {
  return (
    <T size={19} w={600} style={{ marginTop: 24, marginBottom: 4 }}>
      {title} · {count}
    </T>
  );
}
function Empty({ children }: { children: string }) {
  return (
    <T size={14.5} i color={colors.neutral700} style={{ paddingVertical: 10 }}>
      {children}
    </T>
  );
}
