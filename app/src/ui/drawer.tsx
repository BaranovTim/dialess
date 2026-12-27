// The side panel behind the menu button: scheduled calls on top, then your call history.
// It covers 80% of the screen from the left; the rest is dimmed. Hold a call to pin, rename,
// archive or delete it.
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Dimensions, Easing, Modal, PanResponder, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useApp } from '../lib/state';
import { allMeta, dropMeta, setMeta } from '../lib/callmeta';
import { pretty, schedText, whenText } from '../lib/format';
import { chainOf, isRoot, lastOf } from '../lib/chain';
import type { Call } from '../lib/api';
import { Avatar, Btn, H3, Row, Sheet, Small, StatusPill, T, Wordmark, tap } from './kit';
import { Icon } from './icons';
import { font } from './theme';
import { Glass } from './glass';

export function HistoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, calls, api, refreshCalls, toast, profile } = useApp();
  const ins = useSafeAreaInsets();
  const width = Math.round(Dimensions.get('window').width * 0.8);
  const x = useRef(new Animated.Value(-width)).current;
  const [visible, setVisible] = useState(open);
  const [meta, setMetaState] = useState(allMeta());
  const [menuFor, setMenuFor] = useState<Call | null>(null);
  const [renaming, setRenaming] = useState<Call | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) {
      setVisible(true); setMetaState(allMeta()); setQuery(''); refreshCalls();
      Animated.timing(x, { toValue: 0, duration: 230, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else if (visible) {
      Animated.timing(x, { toValue: -width, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => setVisible(false));
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const dim = x.interpolate({ inputRange: [-width, 0], outputRange: [0, 1] });
  const go = (href: string) => { onClose(); setTimeout(() => router.push(href as any), 120); };
  const update = (id: string, patch: any) => { setMeta(id, patch); setMetaState(allMeta()); };

  const scheduled = calls.filter((c) => c.status === 'draft' && c.scheduled_for);
  // One row per chat: its first call's title, the newest call's status.
  const rest = calls.filter((c) => !(c.status === 'draft' && c.scheduled_for) && isRoot(calls, c));
  const titleOf = (c: Call) => meta[c.id]?.title || (c.agent_notes as any)?.title || c.business_name || pretty(c.to_e164) || 'New call';
  const listed = rest.filter((c) => !!meta[c.id]?.archived === showArchived);
  const q = query.trim().toLowerCase(), num = /^[+\d\s()-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  const visibleCalls = listed.filter((c) => !q || (num.length > 2 && c.to_e164.includes(num)) || [titleOf(c), c.business_name, c.headline, c.goal, c.request_text].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (meta[b.id]?.pinned ? 1 : 0) - (meta[a.id]?.pinned ? 1 : 0));
  const archivedCount = rest.filter((c) => meta[c.id]?.archived).length;

  const row = (c: Call) => (
    <SwipeRow key={c.id} onSwipe={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setMenuFor(c); }}>
    <Pressable onPress={() => go('/call/' + c.id)}
      onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); setMenuFor(c); }} delayLongPress={350}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 10, borderRadius: 14, backgroundColor: pressed ? t.surface2 : 'transparent' })}>
      <View style={{ flex: 1 }}>
        <Row gap={6}>
          {meta[c.id]?.pinned ? <Icon name="pin" size={13} color={t.muted} /> : null}
          <T w={600} numberOfLines={1} style={{ flex: 1 }}>{titleOf(c)}</T>
        </Row>
        <Small numberOfLines={1}>{lastOf(calls, c).headline || c.goal || c.request_text || ''}</Small>
      </View>
      <StatusPill call={lastOf(calls, c)} />
    </Pressable>
    </SwipeRow>
  );

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.scrim, opacity: dim }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      {/* A floating glass panel, inset from the screen edges. */}
      <Animated.View style={{ position: 'absolute', top: ins.top + 4, bottom: Math.max(ins.bottom, 10), left: 8, width: width - 8, transform: [{ translateX: x }] }}>
       <Glass kind="thick" style={{ flex: 1, borderRadius: 32, paddingTop: 16, paddingBottom: 6, overflow: 'hidden' }}>
        <View style={{ paddingHorizontal: 18, paddingBottom: 12 }}>
          <Pressable onPress={() => { onClose(); router.dismissTo('/'); }}><Wordmark /></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 20 }}>
          <Pressable onPress={() => go('/scheduled')} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, backgroundColor: pressed ? t.surface2 : t.surface, borderWidth: 1, borderColor: t.dark ? t.line : t.rim })}>
            <Icon name="clock" color={t.text} />
            <View style={{ flex: 1 }}>
              <T w={700}>Scheduled calls</T>
              <Small>{scheduled.length ? scheduled.length + ' planned · next ' + schedText(scheduled[0].scheduled_for!) : 'Plan a call for later'}</Small>
            </View>
            <Icon name="chev" size={16} color={t.muted} />
          </Pressable>
          <Pressable onPress={() => go('/business')} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginTop: 10, borderRadius: 20, backgroundColor: pressed ? t.surface2 : t.surface, borderWidth: 1, borderColor: t.dark ? t.line : t.rim })}>
            <Icon name="brief" color={t.text} />
            <View style={{ flex: 1 }}>
              <T w={700}>Receptionist</T>
              <Small>{profile?.account_type === 'business' ? 'Calls, messages and bookings' : 'Let an AI answer your business calls'}</Small>
            </View>
            <Icon name="chev" size={16} color={t.muted} />
          </Pressable>

          <H3 style={{ marginTop: 22, marginBottom: 6, marginLeft: 10 }}>{showArchived ? 'Archived' : 'History'}</H3>
          {listed.length > 5 ? (
            <TextInput value={query} onChangeText={setQuery} placeholder="Search your calls" placeholderTextColor={t.muted} accessibilityLabel="Search your calls" autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search"
              style={{ fontFamily: font[500], fontSize: 15, color: t.text, backgroundColor: t.field, borderWidth: 1, borderColor: t.dark ? t.line : t.rim, borderRadius: 999, paddingHorizontal: 16, height: 42, marginBottom: 6 }} />
          ) : null}
          {visibleCalls.length ? visibleCalls.map(row) : <Small style={{ marginLeft: 10, marginTop: 6 }}>{q ? 'No calls match.' : showArchived ? 'Nothing archived.' : 'Your calls will show up here.'}</Small>}
          {archivedCount || showArchived ? (
            <Pressable onPress={() => setShowArchived(!showArchived)} style={{ marginTop: 14, marginLeft: 10 }}>
              <Small style={{ fontFamily: font[700] }} color={t.text2}>{showArchived ? '← Back to history' : 'Archived (' + archivedCount + ')'}</Small>
            </Pressable>
          ) : null}
          <Small style={{ marginTop: 18, marginLeft: 10 }}>Hold a call to pin, rename, archive or delete it.</Small>
        </ScrollView>
       </Glass>
      </Animated.View>

      <Sheet visible={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor ? titleOf(menuFor) : ''}>
        {menuFor ? (
          <View style={{ gap: 8 }}>
            <MenuRow icon="pin" label={meta[menuFor.id]?.pinned ? 'Unpin' : 'Pin to top'} onPress={() => { update(menuFor.id, { pinned: !meta[menuFor.id]?.pinned }); setMenuFor(null); }} />
            <MenuRow icon="edit" label="Rename" onPress={() => { setNewTitle(titleOf(menuFor)); setRenaming(menuFor); setMenuFor(null); }} />
            <MenuRow icon="brief" label={meta[menuFor.id]?.archived ? 'Move back to history' : 'Archive'} onPress={() => { update(menuFor.id, { archived: !meta[menuFor.id]?.archived }); setMenuFor(null); }} />
            <MenuRow icon="trash" label="Delete" danger onPress={() => {
              const c = menuFor; setMenuFor(null);
              // A chat is deleted whole: every call in it.
              const ids = chainOf(calls, c.id).reverse();
              Alert.alert('Delete this chat?', 'Every call in it, with its transcript and result, is deleted too. This cannot be undone.', [
                { text: 'Keep it', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: async () => {
                  try { for (const x of ids) await api!.deleteCall(x).catch(() => {}); dropMeta(c.id); setMetaState(allMeta()); refreshCalls(); toast('Chat deleted'); }
                  catch (e: any) { toast(e?.message || 'Could not delete it.'); }
                } },
              ]);
            }} />
          </View>
        ) : null}
      </Sheet>
      <Sheet visible={!!renaming} onClose={() => setRenaming(null)} title="Rename">
        <TextInput value={newTitle} onChangeText={setNewTitle} autoFocus maxLength={60} placeholderTextColor={t.muted}
          style={{ fontFamily: font[600], fontSize: 17, color: t.text, backgroundColor: t.field, borderWidth: 1, borderColor: t.dark ? t.line : t.rim, borderRadius: 16, padding: 14 }} />
        <Btn title="Save" style={{ marginTop: 12 }} onPress={() => { if (renaming) update(renaming.id, { title: newTitle.trim() || undefined }); setRenaming(null); }} />
      </Sheet>
    </Modal>
  );
}

function MenuRow({ icon, label, onPress, danger }: { icon: string; label: string; onPress: () => void; danger?: boolean }) {
  const { t } = useApp();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderRadius: 18, backgroundColor: pressed ? t.surface2 : t.surface })}>
      <Icon name={icon} color={danger ? t.bad : t.text} />
      <T w={600} color={danger ? t.bad : t.text}>{label}</T>
    </Pressable>
  );
}

// Swipe a chat left or right: the same actions as holding it.
function SwipeRow({ children, onSwipe }: { children: React.ReactNode; onSwipe: () => void }) {
  const x = useRef(new Animated.Value(0)).current;
  const cb = useRef(onSwipe); cb.current = onSwipe;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => x.setValue(Math.max(-110, Math.min(110, g.dx))),
    onPanResponderRelease: (_, g) => {
      Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
      if (Math.abs(g.dx) > 64) cb.current();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
  })).current;
  return <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>;
}
