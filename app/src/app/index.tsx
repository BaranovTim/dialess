import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { HistoryDrawer } from '../ui/drawer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useCallerInfo } from '../lib/state';
import { useSession } from '../lib/useSession';
import { pretty, schedText } from '../lib/format';
import { DEMO_PLACES, VALENTINE, draftGroup } from '../lib/groups';
import { AppHeader, Avatar, H1, H3, ListGroup, ListItem, MicBtn, Orb, Pill, Row, Screen, Small, Spinner, StatusPill, T, shadow, tap } from '../ui/kit';
import { Icon } from '../ui/icons';
import { font } from '../ui/theme';
import { stopDictation } from '../lib/dictation';
import { BalancePill } from '../ui/balance';

export default function Home() {
  const s = useSession();
  const { api, calls, refreshCalls, profile, toast, extra, t } = useApp();
  const { firstName } = useCallerInfo();
  const ins = useSafeAreaInsets();
  const params = useLocalSearchParams<{ schedule?: string }>();
  const scheduleMode = params.schedule === '1';
  const [menu, setMenu] = useState(false);
  const demo = api?.mode === 'demo';
  const [text, setText] = useState('');
  const [to, setTo] = useState(demo ? '+370 5 212 3456' : '');
  const [biz, setBiz] = useState(demo ? 'Baltic Smile Dental' : '');
  const [multi, setMulti] = useState(false);
  const [places, setPlaces] = useState<{ to: string; business: string }[]>([{ to: '', business: '' }, { to: '', business: '' }, { to: '', business: '' }]);
  const [busy, setBusy] = useState(false);

  useFocusEffect(React.useCallback(() => { refreshCalls(); }, [refreshCalls]));
  useEffect(() => { if (demo) { setTo('+370 5 212 3456'); setBiz('Baltic Smile Dental'); } }, [demo]);

  if (s === 'welcome') return <Redirect href="/welcome" />;
  if (s === 'loading') return <Screen><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;

  const toggleMulti = () => {
    const m = !multi;
    setMulti(m);
    if (m && demo) {
      setPlaces(DEMO_PLACES.map(([business, num]) => ({ business, to: num })));
      if (!text.trim() || /dentist/i.test(text)) setText(VALENTINE);
    }
  };

  // A new call starts in the language of your previous call; you can change it on the call card.
  const lastLang = (calls.find((c) => c.call_language) || ({} as any)).call_language as string | undefined;
  const submit = async () => {
    const req = text.trim();
    if (!req || busy || !api) return;
    stopDictation();
    setBusy(true);
    try {
      if (multi) {
        const list = places.filter((p) => p.to.trim());
        if (!list.length) return toast('Add at least one number.');
        if (list.length > 1) {
          const href = await draftGroup(api, req, list, extra);
          setText(''); setMulti(false);
          await refreshCalls();
          return router.push(href as any);
        }
        const d = await api.draft(req, list[0].to, list[0].business, undefined, lastLang);
        if (d.blocked) extra[d.call.id] = { alternatives: d.alternatives || [] };
        setText(''); await refreshCalls(); return router.push(('/call/' + d.call.id + (scheduleMode ? '?schedule=1' : '')) as any);
      }
      if (!to.trim()) return toast('Add the number to call.');
      const d = await api.draft(req, to.trim(), biz.trim(), undefined, lastLang);
      if (d.blocked) extra[d.call.id] = { alternatives: d.alternatives || [] };
      setText('');
      await refreshCalls();
      router.push(('/call/' + d.call.id + (scheduleMode ? '?schedule=1' : '')) as any);
    } catch (e: any) { toast(e?.message || 'Something went wrong.'); } finally { setBusy(false); }
  };

  const sched = calls.filter((c) => c.status === 'draft' && c.scheduled_for);
  const recent = calls.filter((c) => !(c.status === 'draft' && c.scheduled_for)).slice(0, 3);

  const numField = (value: string, onChange: (v: string) => void, icon: string, placeholder: string, phone?: boolean) => (
    <Row gap={6} style={{ flex: 1, backgroundColor: t.surface2, borderRadius: 999, paddingHorizontal: 12, height: 38 }}>
      <Icon name={icon} size={15} color={t.muted} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={t.muted} keyboardType={phone ? 'phone-pad' : 'default'}
        style={{ flex: 1, fontFamily: font[500], fontSize: 14, color: t.text }} />
    </Row>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll={false} header={<AppHeader onMenu={() => setMenu(true)} right={<Row gap={8}>{demo ? <View style={{ marginTop: 8 }}><Pill label="Demo" icon="play" /></View> : null}<BalancePill /></Row>} />}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 28, gap: 22, minHeight: 280 }}>
            <Orb size={112} />
            <H1 style={{ textAlign: 'center' }}>{scheduleMode ? 'Schedule a call.\nWho should I call?' : 'Hi ' + firstName + '.\nWho should I call?'}</H1>
            {scheduleMode ? <Small style={{ textAlign: 'center' }}>Write the request as usual. You pick the day and time on the call card.</Small> : null}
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
              <H3 style={{ marginBottom: 10 }}>Recent</H3>
              <ListGroup>
                {recent.map((c) => <ListItem key={c.id} left={<Avatar name={c.business_name || c.to_e164} size={32} />} title={c.business_name || pretty(c.to_e164)} sub={c.headline || c.goal || c.request_text}
                  right={<StatusPill call={c} />} onPress={() => router.push(('/call/' + c.id) as any)} />)}
              </ListGroup>
            </>
          ) : null}
        </ScrollView>

        <View style={{ paddingHorizontal: 16, paddingBottom: Math.max(ins.bottom, 10) }}>
          <View style={{ backgroundColor: t.surface, borderRadius: 26, borderWidth: 1, borderColor: t.line, padding: 14, paddingLeft: 18, paddingBottom: 10, ...shadow(t) }}>
            <TextInput value={text} onChangeText={setText} multiline placeholder="e.g. Move my dentist visit to Friday afternoon. No extra fees." placeholderTextColor={t.muted}
              style={{ fontFamily: font[500], fontSize: 17, lineHeight: 23, color: t.text, minHeight: 48, maxHeight: 130 }} />
            {multi ? (
              <View style={{ gap: 6, marginTop: 8 }}>
                {places.map((p, i) => (
                  <Row key={i} gap={6}>
                    <T w={700} size={13} color={t.muted} style={{ width: 14 }}>{i + 1}</T>
                    {numField(p.to, (v) => setPlaces(places.map((x, j) => (j === i ? { ...x, to: v } : x))), 'phone', 'Number', true)}
                  </Row>
                ))}
              </View>
            ) : (
              <Row gap={6} style={{ marginTop: 8 }}>
                {numField(to, setTo, 'phone', 'Number', true)}
              </Row>
            )}
            <Row gap={6} style={{ marginTop: 8 }}>
              <Pressable onPress={() => { tap(); toggleMulti(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 }}>
                <Icon name={multi ? 'x' : 'users'} size={15} color={t.text2} />
                <Small color={t.text2} style={{ fontFamily: font[600] }}>{multi ? 'Call just one place' : 'Call up to 3 places at once'}</Small>
              </Pressable>
              <View style={{ flex: 1 }} />
              <MicBtn value={text} onText={setText} />
              <Pressable onPress={submit} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center', opacity: text.trim() ? 1 : 0.35 }}>
                {busy ? <Spinner color={t.bg} /> : <Icon name="send" color={t.bg} width={2.2} />}
              </Pressable>
            </Row>
          </View>
        </View>
      </Screen>
      <HistoryDrawer open={menu} onClose={() => setMenu(false)} />
    </KeyboardAvoidingView>
  );
}
