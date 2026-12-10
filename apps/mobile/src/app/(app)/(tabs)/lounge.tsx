import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  chatTime,
  colors,
  deleteLoungeMessage,
  editLoungeMessage,
  fonts,
  getLoungeMessage,
  getLoungeMessages,
  isNetworkError,
  mergeLatestLounge,
  getLoungeRooms,
  isRateLimited,
  sendLoungeMessage,
  unreadCounts,
  type LoungeMessage,
  type ReportTarget,
  openRoom,
} from '@dtour/shared';
import { supabase } from '@/lib/supabase';
import { useMe, useRequireMe } from '@/lib/auth';
import { useData } from '@/lib/useData';
import { reportError } from '@/lib/monitoring';
import { usePresence } from '@/lib/presence';
import { T } from '@/components/T';
import { Icon } from '@/components/Icon';
import { MentionText } from '@/components/Markdown';
import { Avatar, FlairTag, IconBtn, LoadError, Screen, Seal, Tag } from '@/components/ui';
import { ActionSheet, EditSheet, PromoteSheet, ReportSheet, type SheetAction } from '@/components/Sheets';

const SEEN_KEY = 'dtour_lounge_seen';

export default function Lounge() {
  const router = useRouter();
  const viewer = useMe();
  const requireMe = useRequireMe();
  const { online } = usePresence();
  const { data: rooms, error: roomsError, reload: reloadRooms } = useData(() => getLoungeRooms(supabase));
  // A failed message load, shown with a retry; bumping `attempt` loads the room again.
  const [msgError, setMsgError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const params = useLocalSearchParams<{ room?: string }>();
  const [picked, setRoom] = useState(params.room ?? 'global');
  const room = openRoom(rooms, picked);
  useEffect(() => {
    if (params.room) setRoom(params.room); // eslint-disable-line react-hooks/set-state-in-effect
  }, [params.room]);
  const [msgs, setMsgs] = useState<LoungeMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [menu, setMenu] = useState<SheetAction[] | null>(null);
  const [editing, setEditing] = useState<LoungeMessage | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [promoting, setPromoting] = useState<LoungeMessage | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const prepending = useRef(false);
  const list = useRef<FlatList<LoungeMessage>>(null);
  const current = rooms?.find((r) => r.slug === room);

  // Messages + realtime inserts for the open room (optimistic sends reconcile on arrival).
  useEffect(() => {
    let alive = true;
    // Load the room, and again whenever the live connection (re)joins: messages sent, edited or deleted
    // while it was down, or before it first joined, would otherwise never show up.
    let loaded = false;
    const sync = () =>
      getLoungeMessages(supabase, room)
        .then((latest) => {
          if (!alive) return;
          const first = !loaded;
          loaded = true;
          setMsgs((cur) => (first ? latest : mergeLatestLounge(cur, latest)));
          setHasOlder((h) => (first ? false : h) || latest.length >= 60);
          setMsgError(null);
        })
        .catch((e) => {
          // Only an empty room needs the error; a failed catch-up keeps what's on screen.
          if (!alive || loaded) return;
          setMsgError((e as Error).message);
          if (!isNetworkError(e)) reportError(e);
        });
    void sync();
    const ch = supabase
      .channel(`lounge:${room}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'lounge_messages', filter: `room_slug=eq.${room}` },
        async (p) => {
          const full = await getLoungeMessage(supabase, (p.new as { id: number }).id);
          setMsgs((cur) =>
            cur.some((m) => m.id === full.id)
              ? cur
              : [...cur.filter((m) => !(m.pending && m.body === full.body && m.author.id === full.author.id)), full],
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'lounge_messages', filter: `room_slug=eq.${room}` },
        async (p) => {
          const full = await getLoungeMessage(supabase, (p.new as { id: number }).id); // also picks up "Became a thread"
          setMsgs((cur) => cur.map((m) => (m.id === full.id ? full : m)));
        },
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'lounge_messages', filter: `room_slug=eq.${room}` }, (p) => {
        const id = (p.old as { id?: number }).id;
        setMsgs((cur) => cur.filter((m) => m.id !== id));
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void sync();
      });
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, [room, attempt]);

  // Unread counts per room since you last opened it.
  useEffect(() => {
    if (!rooms) return;
    (async () => {
      const seen = JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) ?? '{}') as Record<string, string>;
      seen[room] = new Date().toISOString();
      await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(seen));
      const since = Object.fromEntries(
        rooms.filter((r) => r.slug !== room).map((r) => [r.slug, seen[r.slug] ?? new Date(Date.now() - 864e5).toISOString()]),
      );
      setUnread(await unreadCounts(supabase, since));
    })();
  }, [room, rooms]);

  const send = async () => {
    const me = requireMe();
    if (!me) return;
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    const temp: LoungeMessage = {
      id: -Date.now(),
      room_slug: room,
      body,
      created_at: new Date().toISOString(),
      promoted_thread_id: null,
      pending: true,
      author: {
        id: me.id,
        handle: me.handle,
        display_name: me.display_name,
        branch_code: me.branch_code,
        grad_year: me.grad_year,
        tint: me.tint as never,
        karma: me.karma,
      },
      society: null,
    };
    setMsgs((m) => [...m, temp]);
    try {
      await sendLoungeMessage(supabase, room, me.id, body);
    } catch (e) {
      setMsgs((m) => m.filter((x) => x.id !== temp.id));
      setDraft(body);
      if (isRateLimited(e)) Alert.alert((e as Error).message);
    }
  };

  const openMenu = (m: LoungeMessage) => {
    if (m.pending || m.id < 0) return;
    if (m.author.id === viewer?.id) {
      setMenu([
        { label: 'Edit message', icon: 'pencil-simple-line', onPress: () => setEditing(m) },
        ...(m.promoted_thread_id ? [] : [{ label: 'Turn into a thread', icon: 'arrow-bend-down-right', onPress: () => setPromoting(m) }]),
        {
          label: 'Delete message',
          icon: 'trash',
          danger: true,
          onPress: () =>
            Alert.alert('Delete this message?', undefined, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  const before = msgs;
                  setMsgs((cur) => cur.filter((x) => x.id !== m.id));
                  try {
                    await deleteLoungeMessage(supabase, m.id);
                  } catch (e) {
                    setMsgs(before);
                    Alert.alert('Could not delete', (e as Error).message);
                  }
                },
              },
            ]),
        },
      ]);
    } else {
      setMenu([
        { label: 'Report message', icon: 'flag', danger: true, onPress: () => requireMe() && setReport({ loungeMessageId: m.id }) },
      ]);
    }
  };
  const saveEdit = async ({ body }: { body: string }) => {
    if (!editing) return;
    try {
      await editLoungeMessage(supabase, editing.id, body);
      setMsgs((cur) => cur.map((x) => (x.id === editing.id ? { ...x, body: body.trim(), edited_at: new Date().toISOString() } : x)));
    } catch (e) {
      Alert.alert('Could not save', (e as Error).message);
      throw e;
    }
  };

  return (
    <Screen>
      <ActionSheet visible={!!menu} actions={menu ?? []} onClose={() => setMenu(null)} />
      {editing && (
        <EditSheet visible heading="Edit message" body={editing.body} maxLength={1000} onSave={saveEdit} onClose={() => setEditing(null)} />
      )}
      {promoting && (
        <PromoteSheet
          key={promoting.id}
          message={promoting}
          onClose={() => setPromoting(null)}
          onDone={(id) => router.push(`/thread/${id}`)}
        />
      )}
      <ReportSheet target={report} onClose={() => setReport(null)} onDone={(msg) => Alert.alert(msg)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 8 }}>
        <T size={28} w={600}>
          Lounge
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent }} />
          <T size={12.5} color={colors.neutral700}>
            {online.length} here
          </T>
        </View>
        <View style={{ marginLeft: 'auto' }}>
          <IconBtn name="users-three" label="Who's here" onPress={() => router.navigate('/boards')} />
        </View>
      </View>
      <View style={{ borderBottomWidth: 1, borderBottomColor: colors.divider }}>
        <ScrollView
          horizontal
          accessibilityRole="tablist"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 18, paddingHorizontal: 20, paddingTop: 6 }}
        >
          {rooms?.map((r) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: r.slug === room }}
              accessibilityLabel={`${r.label}${r.slug !== room && unread[r.slug] ? `, ${unread[r.slug]} unread` : ''}`}
              key={r.slug}
              onPress={() => setRoom(r.slug)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingBottom: 8,
                borderBottomWidth: 2,
                borderBottomColor: r.slug === room ? colors.accent : 'transparent',
                minHeight: 36,
              }}
            >
              <T size={14.5} w={600} color={r.slug === room ? colors.accent700 : colors.neutral700}>
                {r.label}
              </T>
              {r.slug !== room && unread[r.slug] ? <Tag tone="accent2">{String(unread[r.slug])}</Tag> : null}
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {current?.pinned_text && (
        <Pressable
          accessibilityRole="link"
          onPress={() => current.pinned_thread_id && router.push(`/thread/${current.pinned_thread_id}`)}
          style={{
            marginTop: 12,
            marginHorizontal: 20,
            paddingVertical: 10,
            paddingHorizontal: 12,
            backgroundColor: colors.accent100,
            borderRadius: 2,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Icon name="push-pin" size={16} color={colors.accent700} />
          <T size={13} color={colors.accent900} style={{ flex: 1 }}>
            <T size={13} w={600} color={colors.accent900}>
              Pinned:
            </T>{' '}
            {current.pinned_text}
          </T>
        </Pressable>
      )}
      <LoadError
        error={roomsError ?? msgError}
        onRetry={async () => {
          if (roomsError) await reloadRooms();
          if (msgError) setAttempt((a) => a + 1);
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <FlatList
          ref={list}
          data={msgs}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 16, gap: 16 }}
          onContentSizeChange={() => {
            if (prepending.current) {
              prepending.current = false;
              return;
            }
            list.current?.scrollToEnd({ animated: false });
          }}
          ListHeaderComponent={
            hasOlder ? (
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  const first = msgs.find((x) => x.id > 0);
                  if (!first) return;
                  let older;
                  try {
                    older = await getLoungeMessages(supabase, room, 60, first.created_at);
                  } catch (e) {
                    Alert.alert('Could not load earlier messages', (e as Error).message);
                    return;
                  }
                  prepending.current = true;
                  setMsgs((cur) => [...older.filter((o) => !cur.some((c) => c.id === o.id)), ...cur]);
                  setHasOlder(older.length >= 60);
                }}
                style={{ alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 14 }}
              >
                <T size={13.5} w={600} color={colors.accent700}>
                  Load earlier messages
                </T>
              </Pressable>
            ) : undefined
          }
          renderItem={({ item: m }) => (
            <Pressable
              onLongPress={() => openMenu(m)}
              delayLongPress={350}
              accessibilityHint="Long-press for more actions"
              // The message is one element for VoiceOver/TalkBack, so its menu and the promoted-thread
              // link (a nested Pressable a screen reader can't reach on its own) are offered as actions.
              accessibilityActions={[
                { name: 'longpress', label: 'More actions' },
                ...(m.promoted ? [{ name: 'openThread', label: 'Open thread' }] : []),
              ]}
              onAccessibilityAction={(e) => {
                if (e.nativeEvent.actionName === 'longpress') openMenu(m);
                else if (e.nativeEvent.actionName === 'openThread' && m.promoted) router.push(`/thread/${m.promoted.id}`);
              }}
              style={{ flexDirection: 'row', gap: 10, opacity: m.pending ? 0.6 : 1 }}
            >
              <Avatar
                person={m.author}
                society={null}
                size={32}
                label={
                  m.society
                    ? m.society.name
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()
                    : undefined
                }
              />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <T size={12.5} w={600}>
                    {m.society?.name ?? m.author.handle}
                  </T>
                  {m.society?.verified ? <Seal /> : <FlairTag person={m.author} />}
                  <T size={12.5} color={colors.neutral700}>
                    {chatTime(m.created_at)}
                    {m.edited_at ? ' · edited' : ''}
                  </T>
                </View>
                <MentionText text={m.body} size={15} lh={1.45} />
                {m.promoted && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push(`/thread/${m.promoted!.id}`)}
                    style={{
                      marginTop: 8,
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      backgroundColor: colors.surface,
                      borderRadius: 2,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Icon name="arrow-bend-down-right" size={17} color={colors.accent} />
                    <T size={13} style={{ flex: 1 }}>
                      Became a thread · {m.promoted.reply_count} replies
                    </T>
                    <T size={13} w={600} color={colors.accent700}>
                      Open
                    </T>
                  </Pressable>
                )}
              </View>
            </Pressable>
          )}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={send}
            returnKeyType="send"
            accessibilityLabel={room === 'global' ? 'Message all of DTU' : `Message ${current?.label ?? ''}`}
            placeholder={
              !viewer ? 'Sign in to join the conversation' : room === 'global' ? 'Message all of DTU' : `Message ${current?.label ?? ''}`
            }
            onFocus={() => {
              if (!viewer) requireMe();
            }}
            placeholderTextColor={colors.neutral700}
            maxLength={1000}
            style={{
              flex: 1,
              height: 44,
              paddingHorizontal: 14,
              backgroundColor: colors.surface,
              borderRadius: 2,
              fontFamily: fonts.regular,
              fontSize: 15,
              color: colors.text,
            }}
          />
          <Pressable
            accessibilityRole="button"
            onPress={send}
            accessibilityLabel="Send"
            style={{
              width: 44,
              height: 44,
              borderRadius: 2,
              backgroundColor: colors.accent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="paper-plane-tilt" size={20} color={colors.bg} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
