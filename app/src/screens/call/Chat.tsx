// The chat: one request and every call that continues it, as one conversation that never ends.
// You write on the right; the AI answers on the left ("Sounds good", the plan, "On it"). While the
// phone rings three dots show; once they answer, a small card shows the live transcript and opens
// when tapped. The card stays after the call with its status, the result arrives as a message,
// and you can carry on from there at any time. Same flow as the website (web/js/app.js).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, LayoutAnimation, Linking, Modal, Platform, Pressable, ScrollView, Share, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useApp, useCallerInfo } from '../../lib/state';
import { Lang, type Bundle, type Call, type CallEvent } from '../../lib/api';
import { callLang, fmtWindow, mmss, nativeName, pendingQuestion, phaseOf, pretty, schedText } from '../../lib/format';
import { chainOf, chatMode, lead, userSaid } from '../../lib/chain';
import { draftGroup } from '../../lib/groups';
import { useCallAudio, type CallAudio } from '../../lib/callAudio';
import { addContact, hasContact } from '../../lib/contacts';
import { stopDictation } from '../../lib/dictation';
import { Btn, Chip, H2, IconBtn, MicBtn, Row, Small, Spinner, T, Wave, tap } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { font } from '../../ui/theme';
import { EventRow } from './Transcript';
import { calendarUrl } from './Result';

const ease = Easing.bezier(0.2, 0.7, 0.2, 1);

function useNow(ms = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}

// New messages rise a few pixels and fade in. What was on screen when the chat opened stays still.
function Enter({ children, animate }: { children: React.ReactNode; animate: boolean }) {
  const a = useRef(new Animated.Value(animate ? 0 : 1)).current;
  useEffect(() => { if (animate) Animated.timing(a, { toValue: 1, duration: 260, easing: ease, useNativeDriver: true }).start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }}>{children}</Animated.View>;
}

// Three dots: the AI is working, or the phone is ringing.
export function Dots({ note }: { note?: string | null }) {
  const { t } = useApp();
  const v = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const loops = v.map((x, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 160),
      Animated.timing(x, { toValue: 1, duration: 420, easing: ease, useNativeDriver: true }),
      Animated.timing(x, { toValue: 0, duration: 420, easing: ease, useNativeDriver: true }),
      Animated.delay((2 - i) * 160),
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [v]);
  return (
    <Row gap={10}>
      <Row gap={5} style={{ height: 20 }}>
        {v.map((x, i) => <Animated.View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.text2,
          opacity: x.interpolate({ inputRange: [0, 1], outputRange: [0.22, 1] }), transform: [{ translateY: x.interpolate({ inputRange: [0, 1], outputRange: [0, -2] }) }] }} />)}
      </Row>
      {note ? <T size={14} color={t.muted}>{note}</T> : null}
    </Row>
  );
}

function Mine({ text, note }: { text: string; note?: string }) {
  const { t } = useApp();
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <View style={{ backgroundColor: t.youBubble, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 15, paddingVertical: 10, maxWidth: '82%' }}>
        <T color={t.youInk} style={{ lineHeight: 21 }}>{text}</T>
      </View>
      {note ? <Small style={{ marginTop: 4, fontSize: 11.5 }}>{note}</Small> : null}
    </View>
  );
}
const Say = ({ children, style }: { children: React.ReactNode; style?: any }) => <T style={[{ lineHeight: 22 }, style]}>{children}</T>;
const B = ({ children }: { children: React.ReactNode }) => <T w={600} style={{ lineHeight: 22 }}>{children}</T>;
function Status({ tone, label }: { tone: 'ok' | 'warn' | 'bad' | 'info'; label: string }) {
  const { t } = useApp();
  const c = tone === 'ok' ? t.ok : tone === 'warn' ? t.warn : tone === 'bad' ? t.bad : t.muted;
  return <Row gap={7}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c }} /><Small>{label}</Small></Row>;
}
function Panel({ children, style }: { children: React.ReactNode; style?: any }) {
  const { t } = useApp();
  return <View style={[{ backgroundColor: t.raised, borderRadius: 16, borderWidth: 1, borderColor: t.line, overflow: 'hidden' }, style]}>{children}</View>;
}
const Chips = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>{children}</View>;

export function ChatScreen({ id, wantSchedule }: { id: string; wantSchedule?: boolean }) {
  const { api, calls, refreshCalls, toast, t, extra } = useApp();
  const { showOriginal, ownNumber, callerText } = useCallerInfo();
  const ins = useSafeAreaInsets();
  const ids = chainOf(calls, id);
  const activeId = ids[ids.length - 1];
  const [bundles, setBundles] = useState<Record<string, Bundle>>({});
  const [pending, setPending] = useState<{ text: string; note: string | null } | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [pick, setPick] = useState<string | null>(null);
  const [sel, setSel] = useState<Record<number, string>>({}); // picked answers to the questions before a call
  const [box, setBox] = useState('');
  const [sending, setSending] = useState(false);
  const [phraseFor, setPhraseFor] = useState<Call | null>(null);
  const [, bump] = useState(0);
  const timer = useRef<any>(null);
  const alive = useRef(true);
  const lastPhase = useRef<string | null>(null);
  const painted = useRef(false);
  const scroll = useRef<any>(null);
  const near = useRef(true);
  const active = bundles[activeId];

  // The earlier calls in the chat: loaded once, they don't change any more.
  useEffect(() => {
    ids.filter((x) => x !== activeId && !bundles[x]).forEach((x) => {
      api?.load(x).then((b) => setBundles((m) => ({ ...m, [x]: b }))).catch(() => {});
    });
  }, [ids.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  // The newest call: kept fresh while it is live.
  const load = useCallback(async () => {
    clearTimeout(timer.current);
    if (!api || !activeId) return;
    let next: Bundle;
    try { next = await api.load(activeId); }
    catch (e: any) {
      if (!alive.current) return;
      if (e?.code === 'not_found') { toast('That call is not here any more.'); router.replace('/'); return; }
      timer.current = setTimeout(load, 2500);
      return;
    }
    if (!alive.current) return;
    setBundles((m) => ({ ...m, [activeId]: next }));
    const ph = phaseOf(next.call);
    if (lastPhase.current && lastPhase.current !== ph) {
      refreshCalls();
      if (ph === 'live' && lastPhase.current === 'calling') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (ph === 'result') {
        const o = next.result?.outcome;
        Haptics.notificationAsync(o === 'done' ? Haptics.NotificationFeedbackType.Success : o === 'failed' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning).catch(() => {});
      }
    }
    lastPhase.current = ph;
    if (ph === 'calling' || ph === 'live' || ph === 'writing') timer.current = setTimeout(load, ph === 'live' ? 700 : 1000);
    else if (ph === 'draft' && next.call.scheduled_for) timer.current = setTimeout(load, 3000);
  }, [api, activeId, toast, refreshCalls]);

  useEffect(() => { alive.current = true; lastPhase.current = null; load(); return () => { alive.current = false; clearTimeout(timer.current); }; }, [load]);
  // Back from editing the plan: show it as it is now.
  useFocusEffect(useCallback(() => { if (painted.current) load(); }, [load]));
  useEffect(() => { if (active) setTimeout(() => { painted.current = true; }, 400); }, [!!active]); // eslint-disable-line react-hooks/exhaustive-deps

  const audio = useCallAudio(api, active?.call, active?.events);
  const q = active && active.call.status === 'waiting_for_user' ? active.events.filter((e) => e.kind === 'question' && e.meta?.status === 'waiting').pop() : null;
  useEffect(() => { if (q) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); }, [q?.id]);

  // ---- moving on in the chat: every new call is created first, then the chat follows it.
  const soft = () => LayoutAnimation.configureNext(LayoutAnimation.create(320, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
  const follow = async (newId: string) => { await refreshCalls(); soft(); setPending(null); router.setParams({ id: newId }); };
  const [unfold, setUnfold] = useState<Record<string, boolean>>({});
  const run = async (show: { text: string; note: string | null } | null, fn: () => Promise<void>) => {
    if (show) setPending(show);
    // A question can take a few seconds (the AI checks the web): say so, so the dots don't look stuck.
    if (show && show.note === 'One moment…') setTimeout(() => setPending((p) => (p && p.note === 'One moment…' ? { ...p, note: 'Checking on the web…' } : p)), 4000);
    try { await fn(); } catch (e: any) {
      setPending(null);
      if (e?.code === 'insufficient_balance') { toast(e.message); router.push('/balance'); return; }
      toast(e?.message || 'Something went wrong.');
    }
  };
  const draft = (text: string, c: Call, o: { replaces?: string; follow?: boolean; shown?: string; intent?: 'call' }) => {
    const num = (/(\+?\d[\d ().-]{6,}\d)/.exec(o.shown || text) || [])[1] || '';
    return run({ text: o.shown || text, note: o.intent === 'call' ? 'Writing the plan…' : 'One moment…' }, async () => {
      const lastLang = (calls.find((x) => x.call_language) || ({} as any)).call_language;
      const d = await api!.draft(text, num || (o.follow ? '' : c.to_e164), num ? '' : (o.follow ? '' : c.business_name), o.replaces, lastLang,
        { followUpOf: o.follow ? c.id : (c.parent_call_id || undefined), intent: o.intent, said: o.intent === 'call' ? o.shown : undefined });
      if (d.blocked) extra[d.call.id] = { alternatives: d.alternatives || [] };
      await follow(d.call.id);
    });
  };
  const confirm = async (b: Bundle) => {
    setBundles((m) => ({ ...m, [b.call.id]: { ...b, call: { ...b.call, status: 'confirmed', scheduled_for: null } } }));
    try { await api!.confirm(b.call.id); }
    catch (e: any) {
      setBundles((m) => ({ ...m, [b.call.id]: b }));
      if (e?.code === 'insufficient_balance') { toast(e.message); router.push('/balance'); return; }
      toast(e?.message || 'The call could not be started.');
    }
    await load(); refreshCalls();
  };
  const again = (c: Call, label: string, opts: { inMinutes?: number; fromDialess?: boolean }) => run({ text: label, note: opts.inMinutes ? null : 'Calling…' }, async () => {
    const nc = await api!.again(c.id, opts);
    if (opts.inMinutes) toast('Planned. I\'ll call ' + (nc.business_name || 'them') + ' ' + schedText(nc.scheduled_for!) + '.');
    await follow(nc.id);
  });
  const callback = (c: Call, body: any, shown: string) => run({ text: shown, note: 'Calling them back…' }, async () => {
    const nc = await api!.callback(c.id, body);
    await follow(nc.id);
  });
  const answerLater = (b: Bundle, text: string) => {
    const pq = pendingQuestion(b);
    const held = (b.result?.offers || []).find((o) => o.within_limits);
    const choice = 'They asked: "' + (pq?.text_user_lang || '') + '". My answer: ' + text + '.' + (held ? ' Then book ' + held.label + '.' : '');
    return callback(b.call, { choice: choice.slice(0, 300), answer: text }, text);
  };
  const answerNow = async (c: Call, text: string) => {
    setPending({ text, note: null });
    try { await api!.answer(c.id, text); await load(); } catch (e: any) { toast(e?.message || 'Could not send it.'); } finally { setPending(null); }
  };
  const clarify = async (b: Bundle, typed: string) => {
    const c = b.call, qs: { question: string }[] = c.agent_notes?.clarify || [];
    const answers: string[] = [], shown: string[] = [];
    qs.forEach((qq, i) => { if (sel[i]) { answers.push(qq.question + ' → ' + sel[i]); shown.push(sel[i]); } });
    if (typed) { answers.push((qs.length === 1 ? qs[0].question : 'Also') + ' → ' + typed); shown.push(typed); }
    if (!answers.length) { toast('Pick an answer, or type it below.'); return; }
    const text = c.request_text.replace(/\s*\nAnswers:[\s\S]*$/, '') + '\nAnswers: ' + answers.join('; ');
    setSel({});
    const pg = extra.pendingGroup && extra.pendingGroup.firstId === c.id ? extra.pendingGroup : null;
    if (pg) {
      extra.pendingGroup = null;
      return run({ text: shown.join(' · '), note: 'Planning ' + pg.places.length + ' calls…' }, async () => {
        const href = await draftGroup(api!, text, pg.places, extra, c.id); await refreshCalls(); router.replace(href as any);
      });
    }
    // Your answers are a new message under the questions: nothing earlier in the chat is replaced.
    return draft('Answers: ' + answers.join('; '), c, { follow: true, shown: shown.join(' · ') });
  };
  const send = async () => {
    const text = box.trim();
    if (!text || sending || !active) return;
    const m = chatMode(active, extra), c = active.call;
    if (m.k === 'wait') return toast('One moment, I\'m writing up the call.');
    stopDictation();
    setBox(''); setSending(true);
    try {
      if (m.k === 'answer') await answerNow(c, text);
      else if (m.k === 'hint') {
        setPending({ text, note: null });
        try { await api!.hint(c.id, text); await load(); } catch (e: any) { toast(e?.message || 'Could not send it.'); } finally { setPending(null); }
      }
      else if (m.k === 'later') await answerLater(active, text);
      else if (m.k === 'choice') await callback(c, { choice: text }, text);
      else if (m.k === 'clarify') await clarify(active, text);
      else if (m.k === 'redraft') await draft(text, c, { follow: true });
      else await draft(text, c, { follow: true });
    } finally { setSending(false); }
  };

  // ---- the messages
  const name = (c: Call) => c.business_name || pretty(c.to_e164) || 'them';
  const items: [string, React.ReactNode][] = [];
  ids.forEach((cid) => {
    const b = bundles[cid];
    if (!b) return;
    const last = cid === activeId, c = b.call, ph = phaseOf(c), said = userSaid(c);
    items.push(['u' + cid, <Mine text={said.main} />]);
    if (said.answers) items.push(['ua' + cid, <Mine text={said.answers} />]);
    // A question answered like a chatbot, with an offer to make a call card. Nothing is dialled.
    if (c.agent_notes?.chat) {
      const n = c.agent_notes;
      items.push(['t' + cid, (
        <View>
          {String(n.reply || '').split(/\n+/).map((para: string, i: number) => <Say key={i} style={i ? { marginTop: 10 } : undefined}>{para}</Say>)}
          {last && n.call_request ? <Chips><Chip icon="phone" label={n.offer || 'Make a call card'} onPress={() => draft(n.call_request, c, { follow: true, intent: 'call', shown: n.offer || 'Make a call card' })} /></Chips> : null}
        </View>
      )]);
      return;
    }
    if (ph === 'blocked') { items.push(['b' + cid, <Blocked b={b} last={last} onAlt={(a) => draft(a, c, { follow: true })} />]); return; }
    if (ph === 'draft') {
      const cq = c.agent_notes?.clarify || [];
      if (cq.length && !(extra[c.id] && extra[c.id].skipClarify)) {
        items.push(['c' + cid, (
          <View>
            <Say>{cq.length > 1 ? 'Before I call, a couple of things:' : 'Before I call, one thing:'}</Say>
            {cq.map((qq: any, i: number) => (
              <View key={i} style={{ marginTop: 14 }}>
                <T w={500} size={17}>{qq.question}</T>
                {last && qq.options?.length ? <Chips>{qq.options.map((o: string) => <Chip key={o} label={o} selected={sel[i] === o} onPress={() => setSel({ ...sel, [i]: sel[i] === o ? '' : o })} />)}</Chips> : null}
              </View>
            ))}
            {last ? (
              <Row gap={14} style={{ marginTop: 16 }}>
                <Btn small title="Continue" onPress={() => clarify(b, '')} />
                <Pressable onPress={() => { extra[c.id] = { ...(extra[c.id] || {}), skipClarify: true }; bump((n) => n + 1); }} hitSlop={8}><Small color={t.text2}>Skip</Small></Pressable>
              </Row>
            ) : null}
            {last ? <Small style={{ marginTop: 10 }}>Or type the answer below.</Small> : null}
          </View>
        )]);
      } else items.push(['d' + cid, <Plan b={b} last={last} onCall={() => confirm(b)} ownNumber={ownNumber} callerText={callerText} wantSchedule={wantSchedule}
        folded={!last && !unfold[cid]} onFold={() => { tap(); soft(); setUnfold({ ...unfold, [cid]: !unfold[cid] }); }} />]);
      return;
    }
    const back = !!(c.parent_call_id && /Call back:/.test(c.goal || ''));
    const againCall = /^(Try again|Call from)/.test(c.agent_notes?.user_said || '');
    items.push(['g' + cid, <Say>{againCall ? 'Calling again.' : back ? 'Got it. Calling them back.' : <>{lead(c.id, ['On it.', 'Sounds good.', 'On it.'])} Calling <B>{name(c)}</B>.</>}</Say>]);
    items.push(['k' + cid, <CallCard b={b} open={!!open[cid]} onToggle={() => { tap(); setOpen({ ...open, [cid]: !open[cid] }); }} audio={last ? audio : undefined} showOriginal={showOriginal} reload={load} />]);
    b.events.forEach((e) => {
      if (e.kind === 'question') items.push(['q' + e.id, <Question e={e} b={b} last={last} onAnswer={(a) => answerNow(c, a)} showOriginal={showOriginal} />]);
      else if (e.kind === 'answer') items.push(['a' + e.id, <Mine text={e.text_user_lang || ''} />]);
      else if (e.kind === 'hint') items.push(['h' + e.id, <Mine text={e.text_user_lang || ''} note="Note for the AI" />]);
    });
    if (ph === 'result') items.push(['r' + cid, (
      <ResultMsg b={b} last={last} pick={pick} setPick={setPick}
        onAgain={(label, o) => again(c, label, o)} onCallback={(body, shown) => callback(c, body, shown)} onAnswerLater={(a) => answerLater(b, a)}
        onMarkDone={async () => { try { await api!.markDone(c.id); toast('Marked as done'); refreshCalls(); await load(); } catch (e: any) { toast(e?.message || 'Could not change it.'); } }}
        onPhrase={() => setPhraseFor(c)} />
    )]);
  });
  if (pending) {
    items.push(['p-u', <Mine text={pending.text} />]);
    if (pending.note != null) items.push(['p-ai', <Dots note={pending.note} />]);
  }

  const mode = chatMode(active, extra);
  const title = (bundles[ids[0]]?.call.agent_notes?.title) || (active ? name(active.call) : '');
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: ins.top }}>
        <Row style={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8 }}>
          <IconBtn name="back" ghost onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label="Back" />
          <T w={500} size={16} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</T>
          <View style={{ width: 40 }} />
        </Row>
        <View style={{ height: 1, backgroundColor: t.line }} />
      </View>
      {!active ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Spinner /></View> : (
        <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 20, paddingBottom: 16, gap: 18 }} keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false} scrollEventThrottle={64}
          onScroll={(e) => { const n = e.nativeEvent; near.current = n.contentSize.height - n.contentOffset.y - n.layoutMeasurement.height < 160; }}
          onContentSizeChange={() => { if (near.current || !painted.current) scroll.current?.scrollToEnd({ animated: painted.current }); }}>
          {items.map(([k, node]) => <Enter key={k} animate={painted.current}>{node}</Enter>)}
        </ScrollView>
      )}
      <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: Math.max(ins.bottom, 10) }}>
        <Row gap={6} style={{ backgroundColor: t.raised, borderRadius: 22, borderWidth: 1, borderColor: t.line, paddingLeft: 16, paddingRight: 6, paddingVertical: 6, alignItems: 'flex-end' }}>
          <TextInput value={box} onChangeText={setBox} multiline placeholder={mode.ph} placeholderTextColor={t.muted}
            style={{ flex: 1, fontFamily: font[400], fontSize: 16, lineHeight: 21, color: t.text, maxHeight: 120, paddingTop: 8, paddingBottom: 8 }} />
          <MicBtn value={box} onText={setBox} size={36} />
          <Pressable onPress={send} accessibilityLabel="Send" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center', opacity: box.trim() ? 1 : 0.3 }}>
            {sending ? <Spinner color={t.bg} /> : <Icon name="send" size={17} color={t.bg} width={2.2} />}
          </Pressable>
        </Row>
      </View>
      <Phrase c={phraseFor} onClose={() => setPhraseFor(null)} />
    </KeyboardAvoidingView>
  );
}

// ---- before the call: the plan, with one Call button. Nothing is dialled before it.
// Three small dots: an earlier plan, folded after a newer one arrived. A tap opens or folds it.
function FoldDots({ onPress, label }: { onPress: () => void; label: string }) {
  const { t } = useApp();
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 5, alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 12 }}>
      {[0, 1, 2].map((i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: t.muted }} />)}
    </Pressable>
  );
}

function Plan({ b, last, onCall, ownNumber, callerText, wantSchedule, folded, onFold }: { b: Bundle; last: boolean; onCall: () => any; ownNumber: boolean; callerText: string; wantSchedule?: boolean; folded?: boolean; onFold?: () => void }) {
  const { t, api } = useApp();
  const c = b.call, L = c.limits || ({} as any);
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => { if (last) api?.callPrice?.(c.id).then((r) => setPrice(r.price_per_minute_cents)).catch(() => {}); }, [api, c.id, c.to_e164, c.caller_id_id, last]);
  const edit = (schedule?: boolean) => { tap(); router.push(('/plan/' + c.id + (schedule ? '?schedule=1' : '')) as any); };
  const w = (L.time_windows || [])[0];
  const [wa, wb] = fmtWindow(w);
  const fee = Number(L.max_extra_fee_eur) || 0;
  const row = (k: string, v: React.ReactNode, first?: boolean) => (
    <Row gap={12} style={{ alignItems: 'flex-start', paddingVertical: 11, borderTopWidth: first ? 0 : 1, borderTopColor: t.line }}>
      <Small style={{ width: 64, marginTop: 1 }}>{k}</Small>
      <View style={{ flex: 1 }}>{typeof v === 'string' ? <T size={14.5}>{v}</T> : v}</View>
    </Row>
  );
  const head = c.scheduled_for
    ? <Say>Scheduled. I'll call <B>{c.business_name || pretty(c.to_e164)}</B> {schedText(c.scheduled_for)}.</Say>
    : <Say>{lead(c.id, ['Sounds good.', 'Got it.', 'On it.'])} Here's what I'll do.</Say>;
  if (folded) return <FoldDots onPress={onFold!} label="Show the earlier plan" />;
  return (
    <View>
      {!last && onFold ? <FoldDots onPress={onFold} label="Fold the earlier plan" /> : null}
      {head}
      <Panel style={{ marginTop: 12, paddingHorizontal: 16, paddingVertical: 4 }}>
        {row('Calling', <View><T w={500} size={14.5}>{c.business_name || 'Unknown business'}</T><Small>{pretty(c.to_e164)}</Small></View>, true)}
        {row('Goal', c.goal)}
        {row('Limits', (
          <View style={{ gap: 4 }}>
            <T size={14.5}>{w ? wa + wb : 'Any time'}</T>
            <T size={14.5}>Extra fees: {fee ? 'up to $' + fee : 'none'}</T>
            <T size={14.5}>Another person: {L.other_provider_ok === false ? 'no' + (L.current_provider ? ', only ' + L.current_provider : '') : 'OK'}</T>
            {(L.must_keep || []).map((k: string, i: number) => <T key={i} size={14.5}>{k}</T>)}
          </View>
        ))}
        {row('Speaks', nativeName(callLang(c)))}
        {row('From', ownNumber ? callerText : 'The Dialess number')}
      </Panel>
      {c.agent_notes?.schedule_problem ? <Small style={{ marginTop: 10 }} color={t.warn}>The scheduled call did not start. {c.agent_notes.schedule_problem}</Small> : null}
      {last && (c.agent_notes?.missing_info || []).length ? <Small style={{ marginTop: 10 }} color={t.text2}>{c.agent_notes.missing_info.join(' ')} Tap Edit to add it to the goal.</Small> : null}
      {last ? (
        <>
          <Row gap={10} style={{ marginTop: 16 }}>
            {wantSchedule && !c.scheduled_for ? (
              <>
                <Btn small title="Pick a time" icon="clock" onPress={() => edit(true)} />
                <Btn small kind="secondary" title="Call now" icon="phone" onPress={onCall} />
              </>
            ) : (
              <>
                <Btn small title={c.scheduled_for ? 'Call now' : 'Call'} icon="phone" onPress={onCall} />
                <Btn small kind="secondary" title={c.scheduled_for ? 'Change' : 'Later'} icon="clock" onPress={() => edit(true)} />
              </>
            )}
            <Btn small kind="ghost" title="Edit" onPress={() => edit()} />
          </Row>
          <Small style={{ marginTop: 10, lineHeight: 18 }}>
            Nothing is dialled until you tap Call. I say I'm an AI and that the call is transcribed.{price ? ' $' + (price / 100).toFixed(2) + ' a minute, only while connected.' : ''}
          </Small>
        </>
      ) : null}
    </View>
  );
}

function Blocked({ b, last, onAlt }: { b: Bundle; last: boolean; onAlt: (a: string) => any }) {
  const { extra } = useApp();
  const c = b.call;
  const alts: string[] = (extra[c.id] && extra[c.id].alternatives) || c.agent_notes?.alternatives || [];
  return (
    <View>
      <Say>I can't make this call. {c.blocked_reason || ''}</Say>
      <Small style={{ marginTop: 10, lineHeight: 18 }}>I never make payments, read out card or ID numbers, answer bank security questions or call emergency numbers.</Small>
      {last && alts.length ? <><Say style={{ marginTop: 12 }}>I can do this instead:</Say><Chips>{alts.map((a) => <Chip key={a} label={a} onPress={() => onAlt(a)} />)}</Chips></> : null}
    </View>
  );
}

// ---- the call: dots while it rings, then a small card that opens into the transcript.
function failLabel(b: Bundle) {
  const r = b.result?.failure?.reason || '';
  return r === 'no-answer' || r === 'no_answer' ? 'No answer' : r === 'busy' ? 'Line busy' : r === 'canceled' ? 'Cancelled' : r === 'caller_blocked' ? 'Number not accepted' : 'Didn\'t connect';
}
function CallCard({ b, open, onToggle, audio, showOriginal, reload }: { b: Bundle; open: boolean; onToggle: () => void; audio?: CallAudio; showOriginal: boolean; reload: () => any }) {
  const { t, api, toast } = useApp();
  const now = useNow();
  const c = b.call, st = c.status;
  const nm = c.business_name || pretty(c.to_e164);
  const act = async (fn: () => Promise<any>) => { tap(); try { await fn(); await reload(); } catch (e: any) { toast(e?.message || 'Something went wrong.'); } };
  if (st === 'confirmed' || st === 'ringing') {
    return (
      <Row>
        <View style={{ flex: 1 }}><Dots note={st === 'ringing' ? 'Ringing' : 'Dialling'} /></View>
        {audio?.available ? <IconBtn name={audio.muted ? 'volume-off' : 'volume'} ghost size={34} onPress={audio.toggle} label="Sound" /> : null}
        <Pressable onPress={() => act(() => api!.end(c.id))} hitSlop={8}><Small color={t.text2}>Cancel</Small></Pressable>
      </Row>
    );
  }
  const turns = b.events.filter((e) => e.kind === 'turn');
  const live = st === 'in_call' || st === 'waiting_for_user', writing = st === 'ended';
  if (st === 'finished' && !turns.length) {
    return (
      <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.outcome === 'failed' ? t.bad : t.ok }} />
        <T w={500} size={14}>{c.outcome === 'failed' ? failLabel(b) : 'Done'}</T>
        <View style={{ flex: 1 }} /><Small numberOfLines={1}>{nm}</Small>
      </Panel>
    );
  }
  const label = live ? (c.speaking === 'user' ? 'You\'re talking' : 'Live') : writing ? 'Wrapping up' : c.outcome === 'failed' ? 'Ended' : 'Done';
  const dot = live ? t.end : writing ? t.text2 : c.outcome === 'failed' ? t.bad : t.ok;
  const secs = c.started_at ? ((c.ended_at ? new Date(c.ended_at).getTime() : now) - new Date(c.started_at).getTime()) / 1000 : 0;
  const lastTurn = turns[turns.length - 1];
  return (
    <Panel style={live ? { borderColor: t.surface3 } : undefined}>
      <Pressable onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} />
        <T w={500} size={14}>{label}</T>
        <Small>{mmss(c.duration_s != null && st === 'finished' ? c.duration_s : secs)}</Small>
        <View style={{ flex: 1 }} />
        <Small numberOfLines={1} style={{ maxWidth: '45%' }}>{nm}</Small>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Icon name="chevd" size={15} color={t.muted} /></View>
      </Pressable>
      {open ? (
        <View style={{ borderTopWidth: 1, borderTopColor: t.line, paddingHorizontal: 10, paddingVertical: 8, maxHeight: 420 }}>
          <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {b.events.filter((e) => e.kind !== 'question' && e.kind !== 'answer').map((e) => <EventRow key={e.id + '|' + (e.text_user_lang || '')} e={e} c={c} showOriginal={showOriginal} />)}
          </ScrollView>
        </View>
      ) : (
        <View style={{ paddingHorizontal: 16, paddingBottom: 13 }}>
          {lastTurn ? (
            <T size={14} color={t.text2} numberOfLines={2}>
              <T size={12.5} color={t.muted}>{lastTurn.speaker === 'ai' ? 'Dialess  ' : lastTurn.speaker === 'user' ? 'You  ' : nm + '  '}</T>
              {lastTurn.text_user_lang != null ? lastTurn.text_user_lang : lastTurn.text_original || ''}
            </T>
          ) : <Small>Connected. Listening…</Small>}
        </View>
      )}
      {live ? (
        <Row gap={8} style={{ borderTopWidth: 1, borderTopColor: t.line, paddingHorizontal: 12, paddingVertical: 9 }}>
          {c.speaking === 'user' ? (
            <>
              <Wave bars={6} height={16} />
              <Small style={{ flex: 1 }}>{api?.simulate || api?.mode === 'demo' ? 'Simulated, no audio' : 'You\'re speaking'}</Small>
              <Chip label="Hand back" onPress={() => act(() => api!.handback(c.id))} />
            </>
          ) : (
            <>
              {audio?.available ? <IconBtn name={audio.muted ? 'volume-off' : 'volume'} ghost size={34} onPress={audio.toggle} label="Sound" /> : null}
              <Chip label="Take over" icon="mic" onPress={() => act(async () => { const r = await api!.takeover(c.id); if (r.via_phone) toast('Dialess is calling your phone. Answer it to talk to them yourself.'); })} />
              <View style={{ flex: 1 }} />
            </>
          )}
          <Pressable onPress={() => act(() => api!.end(c.id))} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: t.line }}>
            <Icon name="phone-off" size={15} color={t.bad} /><T size={13.5} color={t.bad}>End</T>
          </Pressable>
        </Row>
      ) : null}
    </Panel>
  );
}

function Question({ e, b, last, onAnswer, showOriginal }: { e: CallEvent; b: Bundle; last: boolean; onAnswer: (a: string) => any; showOriginal: boolean }) {
  const { t } = useApp();
  const now = useNow();
  const c = b.call, m = e.meta || {};
  const waiting = last && m.status === 'waiting' && c.status === 'waiting_for_user';
  const left = Math.max(0, (Number(m.timeout_s) || 30) - (now - new Date(m.asked_at || e.at).getTime()) / 1000);
  return (
    <View>
      <Small>{c.business_name || 'They'} asks</Small>
      <T w={500} size={17} style={{ marginTop: 2, lineHeight: 23 }}>{e.text_user_lang}</T>
      {showOriginal && e.text_original && e.text_original !== e.text_user_lang ? <Small style={{ fontStyle: 'italic', marginTop: 4 }}>{e.text_original}</Small> : null}
      {waiting ? (
        <>
          <Chips>{(m.options || []).map((o: string) => <Chip key={o} label={o} onPress={() => onAnswer(o)} />)}</Chips>
          <Row gap={6} style={{ marginTop: 10, flexWrap: 'wrap' }}>
            <Small>{mmss(left)} to answer. If you don't, I'll say I'll call back.</Small>
            <Pressable onPress={() => onAnswer('Not now, call them back later')} hitSlop={8}><Small color={t.text} style={{ textDecorationLine: 'underline' }}>Not now</Small></Pressable>
          </Row>
        </>
      ) : m.status === 'expired' ? <Small style={{ marginTop: 8 }}>No answer in time, so I said I'd call them back.</Small> : null}
    </View>
  );
}

// ---- after the call: what happened, as a message. The chat goes on from here.
function ResultMsg({ b, last, pick, setPick, onAgain, onCallback, onAnswerLater, onMarkDone, onPhrase }: {
  b: Bundle; last: boolean; pick: string | null; setPick: (s: string) => void;
  onAgain: (label: string, o: { inMinutes?: number; fromDialess?: boolean }) => any; onCallback: (body: any, shown: string) => any; onAnswerLater: (a: string) => any;
  onMarkDone: () => any; onPhrase: () => void;
}) {
  const { t, toast } = useApp();
  const [, bump] = useState(0);
  const c = b.call, r = b.result;
  if (!r) return <Say>The call ended, but no result was saved. You can still read the transcript above.</Say>;
  const d = r.details || {};
  const answers = ((d.answers || []) as { question: string; answer: string }[]).filter((a) => a && a.answer);
  const answersEl = answers.length ? (
    <View style={{ marginTop: 10 }}>
      {answers.map((a, i) => (
        <Row key={i} gap={16} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: t.line, alignItems: 'flex-start' }}>
          <Small style={{ flex: 1 }}>{a.question}</Small><T w={500} size={14} style={{ flexShrink: 1, textAlign: 'right' }}>{a.answer}</T>
        </Row>
      ))}
    </View>
  ) : null;
  const checks = (list: { label: string; ok: boolean }[]) => list.map((l, i) => (
    <Row key={i} gap={8} style={{ marginTop: 6, alignItems: 'flex-start' }}><Icon name={l.ok ? 'check' : 'alert'} size={15} color={l.ok ? t.ok : t.warn} /><T size={13.5} color={t.text2} style={{ flex: 1 }}>{l.label}</T></Row>
  ));
  const head = (text?: string) => text ? <T w={500} size={21} style={{ marginTop: 4, lineHeight: 27, letterSpacing: -0.4 }}>{text}</T> : null;

  if (r.outcome === 'done') {
    const sub = [[d.provider, d.business || c.business_name].filter(Boolean).join(' · '), d.note].filter(Boolean).join('\n');
    const cal = calendarUrl(d, c.business_name);
    const share = () => Share.share({ message: [d.business || c.business_name, r.headline, [d.provider, d.note, d.address].filter(Boolean).join(' · '),
      ...answers.map((a) => a.question + ': ' + a.answer), d.summary, pretty(c.to_e164)].filter(Boolean).join('\n') }).catch(() => {});
    return (
      <View>
        <Status tone="ok" label={r.status_line || 'Done'} />
        {head(r.headline)}
        {sub ? <Small style={{ marginTop: 4 }}>{sub}</Small> : null}
        {answersEl}
        {d.summary ? <Say style={{ marginTop: 10 }}>{d.summary}</Say> : null}
        {r.limit_checks?.length ? <View style={{ marginTop: 8 }}>{checks(r.limit_checks)}</View> : null}
        <Chips>
          {cal ? <Chip label="Add to calendar" icon="cal" onPress={() => Linking.openURL(cal).catch(() => toast('Could not open the calendar'))} /> : null}
          {!hasContact(c.to_e164) ? <Chip label="Save number" icon="user" onPress={() => { addContact(d.business || c.business_name || '', c.to_e164); toast('Saved to your contacts'); bump((n) => n + 1); }} /> : null}
          <Chip label="Share" icon="send" onPress={share} />
        </Chips>
      </View>
    );
  }
  const pq = r.outcome === 'needs_ok' ? pendingQuestion(b) : null;
  if (pq) {
    const held = (r.offers || []).find((o) => o.within_limits);
    return (
      <View>
        <Status tone="warn" label="Waiting for your answer" />
        <Say style={{ marginTop: 6 }}>Only you can answer their question above, so I said I'd call them back. Nothing is lost.</Say>
        {held || r.hold_until ? <Small style={{ marginTop: 6 }}>{held ? String(held.label || '').split(' · ').slice(0, 2).join(' · ') + ' is held for you' : 'They hold the offer'}{r.hold_until ? ' until ' + String(r.hold_until).replace(/^until /i, '') : ''}.</Small> : null}
        {last ? <Chips>{(pq.meta.options || []).filter((o: string) => !/don.?t know/i.test(o)).map((o: string) => <Chip key={o} label={o} onPress={() => onAnswerLater(o)} />)}</Chips> : null}
        {last ? <Small style={{ marginTop: 10 }}>Answer here and I'll call them back with it.</Small> : null}
      </View>
    );
  }
  if (r.outcome === 'needs_ok') {
    const offs = r.offers || [];
    return (
      <View>
        <Status tone="warn" label={r.status_line || 'Needs your OK'} />
        {head(r.headline)}
        <Say style={{ marginTop: 6 }}>{d.summary || 'I said I\'d check with you and call back. Nothing is booked yet.'}</Say>
        {r.hold_until ? <Small style={{ marginTop: 6 }}>They hold it until {String(r.hold_until).replace(/^until /i, '')}.</Small> : null}
        {last && offs.length ? (
          <View style={{ gap: 8, marginTop: 14 }}>
            {offs.map((o) => {
              const parts = String(o.label || '').split(' · '), on = pick === o.offer_id;
              return (
                <Pressable key={o.offer_id} onPress={() => { tap(); setPick(o.offer_id); }}>
                  <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderColor: on ? t.text : t.line, borderWidth: on ? 1.5 : 1 }}>
                    <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: on ? 5 : 1.5, borderColor: on ? t.text : t.surface3 }} />
                    <View style={{ flex: 1 }}><T w={500}>{parts[0]}</T>{parts.length > 1 ? <Small>{parts.slice(1).join(' · ')}</Small> : null}</View>
                    <Small color={o.within_limits ? t.ok : t.warn}>{o.within_limits ? 'Inside your limits' : o.tag || (o.fee_eur ? '+$' + o.fee_eur + ' fee' : 'Outside')}</Small>
                  </Panel>
                </Pressable>
              );
            })}
            <Btn small title="Call back and book it" icon="phone" disabled={!pick} onPress={() => {
              const o = offs.find((x) => x.offer_id === pick);
              return onCallback({ offer_id: pick }, String(o?.label || 'Book it').split(' · ').slice(0, 2).join(' · '));
            }} style={{ marginTop: 6 }} />
          </View>
        ) : null}
        {last ? <Small style={{ marginTop: 10 }}>Or type what to tell them.</Small> : null}
      </View>
    );
  }
  if (r.outcome === 'unsure') {
    const uf = r.unsure_fields || [];
    const what = uf.map((f) => f.field + (f.options?.length ? ' (' + f.options.join(' or ') + ')' : '')).join(', ');
    return (
      <View>
        <Status tone="warn" label={r.status_line || 'Unsure'} />
        {head(r.headline)}
        <Say style={{ marginTop: 6 }}>{d.summary || 'I could not confirm everything, and I won\'t guess.'}</Say>
        {answersEl}
        <View style={{ marginTop: 6 }}>{checks([...(r.limit_checks || []), ...uf.map((f) => ({ ok: false, label: f.field + (f.options?.length ? ': ' + f.options.join(' or ') : ': not confirmed') }))])}</View>
        {last ? (
          <Chips>
            <Chip label="All good" icon="check" onPress={onMarkDone} />
            <Chip label="Call to confirm" icon="phone" onPress={() => onCallback({ choice: 'Please confirm the booking details' + (what ? ': ' + what : '') }, 'Call to confirm')} />
          </Chips>
        ) : null}
      </View>
    );
  }
  const f = r.failure || ({} as any);
  return (
    <View>
      <Status tone="bad" label={r.status_line || 'Not done · nothing changed'} />
      {head(r.headline || 'I couldn\'t get through')}
      {f.detail || d.summary ? <Say style={{ marginTop: 6 }}>{f.detail || d.summary}</Say> : null}
      {last ? (
        <>
          <Chips>
            {f.reason === 'caller_blocked' ? <Chip label="Call from the Dialess number" icon="phone" onPress={() => onAgain('Call from the Dialess number', { fromDialess: true })} /> : null}
            <Chip label="Try again" icon="refresh" onPress={() => onAgain('Try again', {})} />
            <Chip label="In 15 minutes" icon="clock" onPress={() => onAgain('Try again in 15 minutes', { inMinutes: 15 })} />
            <Chip label="What to say myself" icon="msg" onPress={onPhrase} />
            <Chip label="Copy number" icon="copy" onPress={async () => { await Clipboard.setStringAsync(c.to_e164); toast('Number copied'); }} />
          </Chips>
          <Small style={{ marginTop: 10 }}>Or tell me what to change, like another number or time.</Small>
        </>
      ) : null}
    </View>
  );
}

function Phrase({ c, onClose }: { c: Call | null; onClose: () => void }) {
  const { t } = useApp();
  if (!c) return null;
  const phrases = Lang.phrases(callLang(c));
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: t.scrim, justifyContent: 'center', padding: 20 }}>
        <Panel style={{ padding: 20 }}>
          <H2>What to say</H2>
          <Small style={{ marginTop: 6, marginBottom: 14 }}>Call {pretty(c.to_e164)} and read this out.</Small>
          <T w={600} size={18}>{phrases[0]} {(c.agent_notes as any)?.opening_lt || c.goal_lt || c.goal}</T>
          <Small style={{ marginTop: 6 }}>Hello! {c.goal}</Small>
          <View style={{ height: 1, backgroundColor: t.line, marginVertical: 12 }} />
          <T w={500}>{phrases[1]}</T><Small>Can you repeat that more slowly?</Small>
          <T w={500} style={{ marginTop: 10 }}>{phrases[2]}</T><Small>Thank you, goodbye!</Small>
          <Btn title="Close" small style={{ marginTop: 16 }} onPress={onClose} />
        </Panel>
      </Pressable>
    </Modal>
  );
}
