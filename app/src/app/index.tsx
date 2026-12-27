import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { HistoryDrawer } from '../ui/drawer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../lib/state';
import { useSession } from '../lib/useSession';
import { pretty, schedText } from '../lib/format';
import { DEMO_PLACES, VALENTINE, draftGroup } from '../lib/groups';
import { AppHeader, Avatar, Bubble, H3, ListGroup, ListItem, MicBtn, Pill, Row, Screen, Sheet, Small, Spinner, StatusPill, T, tap } from '../ui/kit';
import { pickable, removeContact } from '../lib/contacts';
import * as Clipboard from 'expo-clipboard';

// Number fields take digits and one leading +.
const cleanNum = (v: string) => String(v || '').replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
import { Glass } from '../ui/glass';
import { Icon } from '../ui/icons';
import { font } from '../ui/theme';
import { stopDictation } from '../lib/dictation';
import { BalancePill } from '../ui/balance';
import { Dots } from '../screens/call/Chat';

export default function Home() {
  const s = useSession();
  const { api, calls, refreshCalls, profile, identity, toast, extra, t } = useApp();
  const ins = useSafeAreaInsets();
  const params = useLocalSearchParams<{ schedule?: string; fresh?: string; again?: string; text?: string; to?: string; biz?: string }>();
  const scheduleMode = params.schedule === '1';
  const [menu, setMenu] = useState(false);
  const demo = api?.mode === 'demo';
  const [text, setText] = useState('');
  const [to, setTo] = useState(demo ? '+370 5 212 3456' : '');
  const [biz, setBiz] = useState(demo ? 'Baltic Smile Dental' : '');
  // Extra places beyond the first number (up to 3 places in all).
  const [more, setMore] = useState<{ to: string; business: string }[]>([]);
  const multi = more.length > 0;
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState('');
  const [picker, setPicker] = useState(false);
  const [, bump] = useState(0);

  useFocusEffect(React.useCallback(() => { refreshCalls(); }, [refreshCalls]));
  useEffect(() => { if (demo) { setTo('+370 5 212 3456'); setBiz('Baltic Smile Dental'); } }, [demo]);
  // Tapping the logo: start over with an empty request.
  useEffect(() => {
    if (!params.fresh) return;
    setText(''); setMore([]); setPending('');
    setTo(demo ? '+370 5 212 3456' : ''); setBiz(demo ? 'Baltic Smile Dental' : '');
  }, [params.fresh]);

  // "Call again" on a result: the same words, place and number, ready to edit.
  useEffect(() => {
    if (!params.again) return;
    setMore([]); setPending(''); setText(params.text || ''); setTo(params.to || ''); setBiz(params.biz || '');
  }, [params.again]); // eslint-disable-line react-hooks/exhaustive-deps

  if (s === 'welcome') return <Redirect href="/welcome" />;
  if (s === 'loading') return <Screen><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;
  // New accounts verify an ID before their first call.
  if (identity?.required) return <Redirect href="/id" />;

  const addPlace = () => {
    if (more.length >= 2) return;
    // Demo: the first extra place starts the Valentine's Day example with made-up restaurants.
    if (demo && !more.length && (!text.trim() || /dentist/i.test(text))) {
      setText(VALENTINE); setTo(DEMO_PLACES[0][1]); setBiz(DEMO_PLACES[0][0]);
      setMore([{ business: DEMO_PLACES[1][0], to: DEMO_PLACES[1][1] }]);
      return;
    }
    const d = demo ? DEMO_PLACES[more.length + 1] : null;
    setMore([...more, { business: d ? d[0] : '', to: d ? d[1] : '' }]);
  };

  // A new call starts in the language of your previous call; you can change it on the call card.
  const lastLang = (calls.find((c) => c.call_language) || ({} as any)).call_language as string | undefined;
  const submit = async () => {
    const req = text.trim();
    if (!req || busy || !api) return;
    stopDictation();
    setBusy(true); setPending(req);
    try {
      if (multi) {
        const list = [{ to, business: biz }, ...more].filter((p) => p.to.trim());
        if (!list.length) return toast('Add at least one number.');
        if (list.length > 1) {
          const href = await draftGroup(api, req, list, extra);
          setText(''); setMore([]);
          await refreshCalls();
          return router.push(href as any);
        }
        const d = await api.draft(req, list[0].to, list[0].business, undefined, lastLang);
        if (d.blocked) extra[d.call.id] = { alternatives: d.alternatives || [] };
        setText(''); await refreshCalls(); return router.push(('/call/' + d.call.id + (scheduleMode ? '?schedule=1' : '')) as any);
      }
      // No number: the AI finds the place and its number on the server.
      const d = await api.draft(req, to.trim(), biz.trim(), undefined, lastLang);
      if (d.blocked) extra[d.call.id] = { alternatives: d.alternatives || [] };
      setText('');
      await refreshCalls();
      router.push(('/call/' + d.call.id + (scheduleMode ? '?schedule=1' : '')) as any);
    } catch (e: any) { toast(e?.message || 'Something went wrong.'); } finally { setBusy(false); }
  };

  const sched = calls.filter((c) => c.status === 'draft' && c.scheduled_for);
  // Only the latest call that is waiting for you (yellow: needs your OK or a check). Finished ones live in History.
  const recent = calls.filter((c) => c.status === 'finished' && (c.outcome === 'needs_ok' || c.outcome === 'unsure')).slice(0, 1);

  const numField = (value: string, onChange: (v: string) => void, icon: string, placeholder: string, phone?: boolean) => (
    <Row gap={6} style={{ flex: 1, backgroundColor: t.surface2, borderRadius: 999, paddingHorizontal: 12, height: 36 }}>
      <Icon name={icon} size={15} color={t.muted} />
      <TextInput value={value} onChangeText={(v) => onChange(phone ? cleanNum(v) : v)} placeholder={placeholder} placeholderTextColor={t.muted} keyboardType={phone ? 'phone-pad' : 'default'}
        style={{ flex: 1, fontFamily: font[500], fontSize: 14, color: t.text }} />
      {phone ? (
        <Pressable onPress={async () => {
          tap();
          const got = cleanNum(await Clipboard.getStringAsync().catch(() => ''));
          if (!got.replace(/\D/g, '')) return toast('There is no phone number to paste.');
          onChange(got);
        }} hitSlop={8} accessibilityLabel="Paste"><Icon name="paste" size={15} color={t.text2} /></Pressable>
      ) : null}
    </Row>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll={false} header={<AppHeader onMenu={() => setMenu(true)} right={<Row gap={8}>{demo ? <View style={{ marginTop: 8 }}><Pill label="Demo" icon="play" /></View> : null}<BalancePill /></Row>} />}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          {busy && pending ? (
            <View style={{ flex: 1, justifyContent: 'center', gap: 12, paddingVertical: 28 }}>
              <Bubble who="You" text={pending} mine />
              <View style={{ marginLeft: 2 }}><Dots note={!multi && !to.replace(/[^0-9]/g, '') ? 'Finding the place and its number…' : 'Sounds good, one moment…'} /></View>
            </View>
          ) : null}
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 28, gap: 22, minHeight: 280, display: busy && pending ? 'none' : 'flex' }}>
            <View style={{ alignItems: 'center', gap: 8, paddingHorizontal: 12 }}>
              <T w={500} size={28} style={{ textAlign: 'center', lineHeight: 33, letterSpacing: -0.8 }}>{scheduleMode ? 'What should I call about later?' : 'What should I call about?'}</T>
              <Small style={{ textAlign: 'center', fontSize: 14, lineHeight: 19 }}>{scheduleMode ? 'Write it as usual. You pick the day and time next.' : 'Write it like a message. I plan the call, you tap Call, and you follow it in the chat.'}</Small>
            </View>
          </View>
          {sched.length ? (
            <>
              <H3 style={{ marginBottom: 10 }}>Scheduled</H3>
              <ListGroup style={{ marginBottom: 18 }}>
                {sched.map((c) => <ListItem key={c.id} icon="clock" title={c.business_name || pretty(c.to_e164)} sub={c.goal} right={<Pill label={schedText(c.scheduled_for!)} />} onPress={() => router.push(('/call/' + c.id) as any)} />)}
              </ListGroup>
            </>
          ) : null}
          {recent.length ? (
            <>
              <H3 style={{ marginBottom: 10 }}>Waiting for you</H3>
              <ListGroup>
                {recent.map((c) => <ListItem key={c.id} left={<Avatar name={c.business_name || c.to_e164} size={32} />} title={c.business_name || pretty(c.to_e164)} sub={c.headline || c.goal || c.request_text}
                  right={<StatusPill call={c} />} onPress={() => router.push(('/call/' + c.id) as any)} />)}
              </ListGroup>
            </>
          ) : null}
        </ScrollView>

        <View style={{ paddingHorizontal: 16, paddingBottom: Math.max(ins.bottom, 10) }}>
          <Glass style={{ borderRadius: 28, paddingVertical: 11, paddingHorizontal: 12, paddingLeft: 16 }}>
            <TextInput value={text} onChangeText={setText} multiline placeholder="Move my dentist visit to Friday" placeholderTextColor={t.muted}
              style={{ fontFamily: font[500], fontSize: 17, lineHeight: 23, color: t.text, minHeight: 38, maxHeight: 130, paddingVertical: 4 }} />
            <View style={{ gap: 6, marginTop: 6 }}>
              <Row gap={6}>
                {numField(to, setTo, 'phone', 'Number (optional)', true)}
                {pickable(calls).length ? (
                  <Pressable onPress={() => { tap(); setPicker(true); }} hitSlop={8} style={{ padding: 6 }} accessibilityLabel="Saved numbers">
                    <Icon name="users" size={17} color={t.text2} />
                  </Pressable>
                ) : null}
              </Row>
              {more.map((p, i) => (
                <Row key={i} gap={6}>
                  {numField(p.to, (v) => setMore(more.map((x, j) => (j === i ? { ...x, to: v } : x))), 'phone', 'Another number', true)}
                  <Pressable onPress={() => { tap(); setMore(more.filter((_, j) => j !== i)); }} hitSlop={8} style={{ padding: 6 }} accessibilityLabel="Remove this place">
                    <Icon name="x" size={16} color={t.muted} />
                  </Pressable>
                </Row>
              ))}
            </View>
            <Row gap={6} style={{ marginTop: 4 }}>
              {more.length < 2 ? (
                <Pressable onPress={() => { tap(); addPlace(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 }}>
                  <Icon name="plus" size={15} color={t.text2} />
                  <Small color={t.text2} style={{ fontFamily: font[600] }}>Add another place</Small>
                </Pressable>
              ) : null}
              <View style={{ flex: 1 }} />
              <MicBtn value={text} onText={setText} />
              <Pressable onPress={submit} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center', opacity: text.trim() ? 1 : 0.35 }}>
                {busy ? <Spinner color={t.bg} /> : <Icon name="send" color={t.bg} width={2.2} />}
              </Pressable>
            </Row>
          </Glass>
        </View>
      </Screen>
      <HistoryDrawer open={menu} onClose={() => setMenu(false)} />
      <Sheet visible={picker} onClose={() => setPicker(false)} title="Who to call">
        {(() => {
          const list = pickable(calls);
          const saved = list.filter((x) => x.saved), rec = list.filter((x) => !x.saved);
          const row = (x: (typeof list)[number]) => (
            <ListItem key={x.number} left={<Avatar name={x.name || x.number} size={32} />} title={x.name || pretty(x.number)} sub={pretty(x.number)}
              right={x.saved ? (
                <Pressable onPress={() => { tap(); removeContact(x.number); bump((n) => n + 1); }} hitSlop={8} accessibilityLabel="Remove from saved"><Icon name="x" size={16} color={t.muted} /></Pressable>
              ) : undefined}
              onPress={() => { tap(); setTo(pretty(x.number) || x.number); setBiz(x.name || ''); setPicker(false); }} />
          );
          return (
            <View style={{ gap: 10, paddingBottom: 8 }}>
              {saved.length ? <><H3>Saved</H3><ListGroup>{saved.map(row)}</ListGroup></> : <Small>Save a number with “Add to contacts” after a call.</Small>}
              {rec.length ? <><H3 style={{ marginTop: 8 }}>Recent</H3><ListGroup>{rec.map(row)}</ListGroup></> : null}
            </View>
          );
        })()}
      </Sheet>
    </KeyboardAvoidingView>
  );
}
