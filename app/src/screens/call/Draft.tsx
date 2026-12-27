import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useApp, useCallerInfo } from '../../lib/state';
import { Lang } from '../../lib/api';
import { callLang, fmtLocal, fmtWindow, langName, localInput, nativeName, pretty, schedText } from '../../lib/format';
import { draftGroup, finishGroup } from '../../lib/groups';
import { Avatar, Bold, Btn, Bubble, Card, Chip, H3, InputBar, ListGroup, ListItem, MicBtn, Notice, Pill, Row, Screen, Sheet, Small, T, TopBar, AiAvatar } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { font } from '../../ui/theme';
import type { ViewProps } from './types';

function nextDays(n: number) {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(localInput(new Date(Date.now() + i * 864e5)).slice(0, 10));
  return out;
}
const dayLabel = (d: string) => fmtLocal(d + 'T00:00').split(',')[0];
const isTime = (s: string) => /^\d{2}:\d{2}$/.test(s);

function TimeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useApp();
  return (
    <TextInput value={value} onChangeText={(v) => onChange(v.replace(/[^\d:]/g, '').slice(0, 5))} keyboardType="numbers-and-punctuation" placeholder="13:00" placeholderTextColor={t.muted}
      style={{ fontFamily: font[600], fontSize: 18, color: t.text, backgroundColor: t.field, borderWidth: 1, borderColor: t.dark ? t.line : t.rim, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, minWidth: 90, textAlign: 'center' }} />
  );
}

function Clarify({ b, setB }: ViewProps) {
  const { api, extra, refreshCalls, toast, t } = useApp();
  const c = b.call;
  const qs: { question: string; options?: string[] }[] = c.agent_notes.clarify;
  const pg = extra.pendingGroup && extra.pendingGroup.firstId === c.id ? extra.pendingGroup : null;
  const [ans, setAns] = useState<string[]>(qs.map(() => ''));
  const set = (i: number, v: string) => setAns(ans.map((x, j) => (j === i ? v : x)));
  const submit = async () => {
    const answers = qs.map((q, i) => (ans[i].trim() ? q.question + ' → ' + ans[i].trim() : '')).filter(Boolean);
    if (!answers.length) return toast('Pick or type at least one answer, or skip.');
    const text = c.request_text.replace(/\s*Answers:[\s\S]*$/, '') + '\nAnswers: ' + answers.join('; ');
    if (pg) { extra.pendingGroup = null; const href = await draftGroup(api!, text, pg.places, extra, c.id); await refreshCalls(); return router.replace(href as any); }
    const d = await api!.draft(text, c.to_e164, c.business_name, c.id);
    await refreshCalls();
    router.replace(('/call/' + d.call.id) as any);
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<TopBar title="A few quick questions" />} footer={
        <>
          <Btn title="Update the call card" icon="spark" onPress={submit} />
          <Pressable onPress={async () => {
            if (pg) {
              extra.pendingGroup = null;
              try { const href = await finishGroup(api!, c.id, c.request_text, pg.places); await refreshCalls(); router.replace(href as any); } catch (e: any) { toast(e?.message || 'Something went wrong.'); }
              return;
            }
            extra[c.id] = { ...(extra[c.id] || {}), skipClarify: true }; setB({ ...b });
          }} style={{ alignItems: 'center', marginTop: 10 }}>
            <Small>Skip, show me the card · you can edit everything on it</Small>
          </Pressable>
        </>
      }>
        <Bubble who="You" text={c.request_text} mine />
        <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10 }}>
          <AiAvatar size={30} />
          <Card style={{ flex: 1, borderBottomLeftRadius: 6 }} pad={13}><T w={500}>Before I call{pg ? ' ' + pg.places.length + ' places' : ''}, I need to know this, so I don't agree to something you don't want.</T></Card>
        </View>
        {qs.map((q, i) => (
          <Card key={i} style={{ marginTop: 12 }}>
            <T w={700} style={{ marginBottom: 10 }}>{q.question}</T>
            {q.options?.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                {q.options.map((o) => <Chip key={o} label={o} soft selected={ans[i] === o} onPress={() => set(i, ans[i] === o ? '' : o)} />)}
              </View>
            ) : null}
            <Row gap={4} style={{ backgroundColor: t.surface2, borderRadius: 999, paddingLeft: 14, height: 44 }}>
              <TextInput value={q.options?.includes(ans[i]) ? '' : ans[i]} onChangeText={(v) => set(i, v)} placeholder={q.options?.length ? 'Or type or say it…' : 'Type or say it…'} placeholderTextColor={t.muted}
                style={{ flex: 1, fontFamily: font[500], fontSize: 15, color: t.text }} />
              <MicBtn value={q.options?.includes(ans[i]) ? '' : ans[i]} onText={(v) => set(i, v)} size={36} />
            </Row>
          </Card>
        ))}
      </Screen>
    </KeyboardAvoidingView>
  );
}

export function LimitRows({ c, onEdit }: { c: ViewProps['b']['call']; onEdit?: (what: 'time' | 'fee' | 'provider') => void }) {
  const { t } = useApp();
  const L = c.limits || ({} as any);
  const w = L.time_windows || [];
  const fee = Number(L.max_extra_fee_eur) || 0;
  const row = (icon: string, body: React.ReactNode, edit?: () => void, label = 'Edit', key?: string) => (
    <Row key={key} gap={10} style={{ padding: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: t.surface2, marginTop: 8 }}>
      <Icon name={icon} size={19} color={t.text2} />
      <View style={{ flex: 1 }}>{body}</View>
      {edit ? <Pressable onPress={edit} hitSlop={8}><T w={700} size={13}>{label}</T></Pressable> : null}
    </Row>
  );
  return (
    <View style={{ marginTop: -8 }}>
      {(w.length ? w : [null]).map((x: any, i: number) => {
        const [a, bold] = fmtWindow(x);
        return row('cal', x ? <T>{a}<Bold>{bold}</Bold></T> : <T>Time: <Bold>any</Bold></T>, i === 0 && onEdit ? () => onEdit('time') : undefined, 'Edit', 'w' + i);
      })}
      {row('euro', <T>Extra fees: <Bold>{fee ? 'up to $' + fee : 'none'}</Bold></T>, onEdit ? () => onEdit('fee') : undefined)}
      {row('users', <T>Another person: <Bold>{L.other_provider_ok === false ? 'no' + (L.current_provider ? ', only ' + L.current_provider : '') : 'OK'}</Bold></T>, onEdit ? () => onEdit('provider') : undefined, 'Change')}
      {(L.must_keep || []).map((k: string, i: number) => row('lock', <T>{k}</T>, undefined, '', 'k' + i))}
    </View>
  );
}

export function DraftView(props: ViewProps) {
  const { b, setB, reload } = props;
  const { api, extra, callerId, profile, refreshCalls, toast, t } = useApp();
  const { ownNumber, callerText } = useCallerInfo();
  const c = b.call;
  const qp = useLocalSearchParams<{ schedule?: string }>();
  // Numbers you can call from: your own verified number (the default) and the Dialess number.
  const [choices, setChoices] = useState<any[]>([]);
  // Reload on focus too, so the choice appears right after verifying your number.
  useFocusEffect(React.useCallback(() => { api?.callerIds().then(setChoices).catch(() => {}); }, [api]));
  // This call's price a minute: it depends on the number called and the number shown.
  const [price, setPrice] = useState<{ price_per_minute_cents: number; billing_step_seconds: number } | null>(null);
  React.useEffect(() => { api?.callPrice?.(c.id).then(setPrice).catch(() => setPrice(null)); }, [api, c.id, c.to_e164, c.caller_id_id]);
  const [edit, setEdit] = useState<null | 'who' | 'goal' | 'time' | 'fee' | 'lang' | 'schedule'>(qp.schedule === '1' && !b.call.scheduled_for ? 'schedule' : null);
  const [goal, setGoal] = useState(c.goal);
  const [who, setWho] = useState({ business: c.business_name, to: pretty(c.to_e164) });
  const w0 = c.limits?.time_windows?.[0];
  const [tw, setTw] = useState({ d: w0?.from.slice(0, 10) || nextDays(1)[0], from: w0?.from.slice(11, 16) || '13:00', to: w0?.to.slice(11, 16) || '17:00' });
  const [fee, setFee] = useState(String(Number(c.limits?.max_extra_fee_eur) || 0));
  const def = localInput(new Date(Date.now() + 3600e3));
  const [sch, setSch] = useState({ d: def.slice(0, 10), t: def.slice(11, 16) });
  const [schErr, setSchErr] = useState<{ message: string; suggestion: string | null } | null>(null);

  const cq = (c.agent_notes && c.agent_notes.clarify) || [];
  if (!props.editOnly && cq.length && !(extra[c.id] && extra[c.id].skipClarify)) return <Clarify {...props} />;

  const patch = async (body: any) => { const nc = await api!.patchCall(c.id, body); setB({ ...b, call: nc }); setEdit(null); };
  const confirm = async () => {
    // Show "Calling…" right away; the server confirms in the background.
    setB({ ...b, call: { ...c, status: 'confirmed' } });
    try { await api!.confirm(c.id); } catch (e: any) {
      setB(b);
      // Empty balance: say why and open the Balance screen to top up.
      if (e?.code === 'insufficient_balance') { toast(e.message); router.push('/balance'); return; }
      // Anything else: show the call as the server has it now (a call that failed to start shows
      // its result), so the user never sits on a stale card that can't be confirmed any more.
      toast(e?.message || 'The call could not be started.');
      await reload(); refreshCalls();
      return;
    }
    if (props.editOnly) { refreshCalls(); router.back(); return; }
    await reload(); refreshCalls();
  };
  const schedule = async (at: string) => {
    try {
      const nc = await api!.schedule(c.id, at);
      setB({ ...b, call: nc }); setEdit(null); setSchErr(null); refreshCalls();
      toast('Scheduled. I\'ll call ' + (nc.business_name || 'them') + ' ' + schedText(nc.scheduled_for!) + '.');
      if (props.editOnly) { router.back(); return; }
      reload();
    } catch (e: any) {
      if (['closed', 'in_past', 'bad_time', 'too_far'].includes(e?.code)) { setSchErr({ message: e.message, suggestion: e.suggestion || null }); return; }
      throw e;
    }
  };

  const share = (c.share_fields || []).map((f) => f.value).join(' · ') || 'Only your name';
  const missing: string[] = (c.agent_notes && c.agent_notes.missing_info) || [];
  const numLang = Lang.forNumber(c.to_e164);
  const kv = (icon: string, k: string, v: React.ReactNode, onPress?: () => void) => (
    <Pressable disabled={!onPress} onPress={onPress} style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
      <Icon name={icon} size={19} color={t.text2} />
      <View style={{ flex: 1 }}>
        <T w={600} size={12} color={t.muted}>{k}</T>
        {typeof v === 'string' ? <T w={600}>{v}</T> : v}
      </View>
      {onPress ? <T w={700} size={13}>Edit</T> : null}
    </Pressable>
  );

  // Opened from the chat to change the plan: the chat has the Call button, so here it is only Done.
  const footer = props.editOnly && !c.scheduled_for && qp.schedule !== '1' ? (
    <Btn title="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace(('/call/' + c.id) as any))} />
  ) : c.scheduled_for ? (
    <>
      <Notice icon="clock" style={{ marginBottom: 10 }}><T size={13.5}><Bold>Scheduled for {schedText(c.scheduled_for)}.</Bold> I'll call automatically then, with these limits.</T></Notice>
      <Row gap={10}>
        <Btn title="Call now instead" icon="phone" onPress={confirm} style={{ flex: 1 }} />
        <Btn title="Cancel" kind="secondary" onPress={async () => { const nc = await api!.unschedule(c.id); setB({ ...b, call: nc }); refreshCalls(); toast('Schedule cancelled. It is a draft again.'); }} style={{ flex: 0.6 }} />
      </Row>
    </>
  ) : qp.schedule === '1' ? (
    <>
      <Btn title="Schedule a call" icon="clock" onPress={() => setEdit('schedule')} />
      <Row gap={6} style={{ justifyContent: 'center', marginTop: 10 }}>
        <Small>Pick the day and time.</Small>
        <Pressable onPress={confirm} hitSlop={8}><Small style={{ fontFamily: font[700] }} color={t.text}>Call now instead</Small></Pressable>
      </Row>
    </>
  ) : (
    <>
      <Btn title="Confirm and call" icon="phone" onPress={confirm} />
      <Btn title="Schedule a call" icon="clock" kind="secondary" onPress={() => setEdit('schedule')} style={{ marginTop: 10, height: 46 }} />
      <Small style={{ textAlign: 'center', marginTop: 8 }}>Nothing is dialled until you confirm.{price ? ` ${'$' + (price.price_per_minute_cents / 100).toFixed(2)} a minute, ${price.billing_step_seconds === 1 ? 'by the second' : 'per started minute'}, only while connected.` : ''}</Small>
    </>
  );

  return (
    <Screen header={<TopBar title={props.editOnly ? 'The plan' : 'Check before I call'} />} footer={footer}>
      {props.editOnly ? null : <Bubble who="You" text={c.request_text} mine />}
      <Card style={{ marginTop: 10 }} pad={18}>
        <Row>
          <Avatar name={c.business_name || c.to_e164} />
          <View style={{ flex: 1 }}>
            <T w={700} size={17}>{c.business_name || 'Unknown business'}</T>
            <Small>{pretty(c.to_e164)}</Small>
          </View>
          <Pressable onPress={() => setEdit('who')} style={{ backgroundColor: t.surface2, borderRadius: 999, padding: 9 }}><Icon name="edit" size={16} color={t.text} /></Pressable>
        </Row>
        {kv('spark', 'Goal', c.goal, () => { setGoal(c.goal); setEdit('goal'); })}
        {kv('user', 'I can share', share)}
        {kv('globe', 'Call language · the AI speaks', (
          <View>
            <T w={600}>{nativeName(callLang(c))} <T size={13} color={t.muted}>· you read in {langName(c.user_language)}</T></T>
            {numLang && numLang !== callLang(c) ? <Small>This number is in a {langName(numLang)}-speaking country.</Small> : null}
          </View>
        ), () => setEdit('lang'))}
        {kv('phone', 'Calls from', choices.length > 1 ? (
          <View style={{ gap: 8, marginTop: 6 }}>
            {choices.map((cid) => {
              const dialess = cid.twilio_caller_id_sid === 'dialess';
              const sel = (c.caller_id_id || choices[0].id) === cid.id;
              return (
                <Pressable key={cid.id} onPress={() => { if (!sel) patch({ caller_id_id: cid.id }).catch((e) => toast(e?.message || 'Could not change it.')); }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: sel ? t.text : t.surface2 }}>
                  <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: sel ? t.bg : t.muted, alignItems: 'center', justifyContent: 'center' }}>
                    {sel ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.bg }} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <T w={600} color={sel ? t.bg : t.text}>{dialess ? 'The Dialess number' : 'Your number ' + pretty(cid.phone_e164)}</T>
                    <Small color={sel ? t.surface3 : t.muted}>{dialess ? 'If they call back, the AI tells you' : 'They can call you back directly'}</Small>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              <T w={600}>{ownNumber ? 'Your number ' + pretty(callerId!.phone_e164) : callerText}</T>
              {ownNumber ? <Pill tone="ok" label="Verified" icon="check" /> : null}
            </Row>
            {!ownNumber ? <Small>If they call back, the AI answers and tells you.</Small> : null}
            {!ownNumber ? (
              <Pressable onPress={() => router.push('/callerid')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: t.surface2, marginTop: 10 }}>
                <Icon name="phone" size={18} color={t.text2} />
                <View style={{ flex: 1 }}>
                  <T w={600}>Use your own number</T>
                  <Small>Not verified yet. Verify it once so they can call you back directly.</Small>
                </View>
                <T w={700} size={13}>Verify</T>
              </Pressable>
            ) : null}
          </View>
        ))}
      </Card>
      {c.agent_notes?.schedule_problem ? <Notice tone="warn" icon="clock" style={{ marginTop: 12 }}><T size={13.5}><Bold>The scheduled call did not start.</Bold> {c.agent_notes.schedule_problem}</T></Notice> : null}
      {missing.length ? <Notice tone="warn" icon="help" style={{ marginTop: 12 }}><T size={13.5}><Bold>Before I call:</Bold> {missing.join(' ')} Edit the goal to add it.</T></Notice> : null}

      <H3 style={{ marginTop: 22, marginBottom: 10, marginLeft: 4 }}>Your limits · I only agree inside these</H3>
      <Card pad={10}>
        <LimitRows c={c} onEdit={(what) => {
          if (what === 'provider') return patch({ limits: { other_provider_ok: c.limits.other_provider_ok === false } });
          setEdit(what);
        }} />
      </Card>
      <Small style={{ marginTop: 10, marginHorizontal: 4 }}>Anything outside these, I say "I'll check and call back" and ask you first.</Small>
      <Notice icon="shield" style={{ marginTop: 16 }}>
        <T size={13.5}>In my first sentence I say <Bold>I'm an AI calling for you</Bold> and that <Bold>the call is transcribed</Bold> (audio is not recorded). I never share card numbers, ID numbers or bank answers, and never pay.</T>
      </Notice>

      <Sheet visible={edit === 'who'} onClose={() => setEdit(null)} title="Who to call">
        <View style={{ gap: 10 }}>
          <EditField label="Who is it?" value={who.business} onChange={(v) => setWho({ ...who, business: v })} />
          <EditField label="Number to call" value={who.to} onChange={(v) => setWho({ ...who, to: v })} phone />
          <Btn title="Save" onPress={() => patch({ business_name: who.business.trim(), to: who.to.trim() })} />
        </View>
      </Sheet>
      <Sheet visible={edit === 'goal'} onClose={() => setEdit(null)} title="Goal">
        <EditField label="What should the AI get done?" value={goal} onChange={setGoal} multiline />
        <Btn title="Save" onPress={() => patch({ goal: goal.trim() })} style={{ marginTop: 12 }} />
      </Sheet>
      <Sheet visible={edit === 'time'} onClose={() => setEdit(null)} title="When">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {nextDays(10).map((d) => <Chip key={d} label={dayLabel(d)} soft selected={tw.d === d} onPress={() => setTw({ ...tw, d })} />)}
        </View>
        <Row style={{ marginTop: 14 }} gap={10}><TimeInput value={tw.from} onChange={(v) => setTw({ ...tw, from: v })} /><T w={700}>–</T><TimeInput value={tw.to} onChange={(v) => setTw({ ...tw, to: v })} /></Row>
        <Row gap={10} style={{ marginTop: 16 }}>
          <Btn title="Save" style={{ flex: 1 }} onPress={() => {
            if (!isTime(tw.from) || !isTime(tw.to)) return toast('Write times like 13:00.');
            if (tw.to <= tw.from) return toast('The end time has to be after the start time.');
            return patch({ limits: { time_windows: [{ from: tw.d + 'T' + tw.from, to: tw.d + 'T' + tw.to }] } });
          }} />
          <Btn title="Any time" kind="secondary" style={{ flex: 0.7 }} onPress={() => patch({ limits: { time_windows: [] } })} />
        </Row>
      </Sheet>
      <Sheet visible={edit === 'fee'} onClose={() => setEdit(null)} title="Extra fees, like a booking fee">
        <EditField label="Most I'll accept on top of the price, in $ (0 = none)" value={fee} onChange={(v) => setFee(v.replace(/\D/g, ''))} phone />
        <Btn title="Save" style={{ marginTop: 12 }} onPress={() => patch({ limits: { max_extra_fee_eur: Math.max(0, Number(fee) || 0) } })} />
      </Sheet>
      <Sheet visible={edit === 'lang'} onClose={() => setEdit(null)} title="The AI speaks">
        <ListGroup>
          {Lang.CALL_LANGS.map((code) => (
            <ListItem key={code} title={nativeName(code)} sub={langName(code)} right={code === callLang(c) ? <Icon name="check" color={t.ok} width={2.4} /> : null}
              onPress={() => patch({ call_language: code }).then(() => toast('The AI will speak ' + langName(code) + ' on this call'))} />
          ))}
        </ListGroup>
      </Sheet>
      <Sheet visible={edit === 'schedule'} onClose={() => setEdit(null)} title="Call later">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {nextDays(8).map((d) => <Chip key={d} label={dayLabel(d)} soft selected={sch.d === d} onPress={() => setSch({ ...sch, d })} />)}
        </View>
        <Row style={{ marginTop: 14 }}><T w={600}>At</T><TimeInput value={sch.t} onChange={(v) => setSch({ ...sch, t: v })} /></Row>
        {schErr ? (
          <Notice tone="warn" icon="alert" style={{ marginTop: 12 }}>
            <T size={13.5}>{schErr.message}</T>
            {schErr.suggestion ? <Pressable onPress={() => schedule(schErr.suggestion!)}><T size={13.5} w={700} style={{ marginTop: 6, textDecorationLine: 'underline' }}>Schedule for {fmtLocal(schErr.suggestion)} instead</T></Pressable> : null}
          </Notice>
        ) : null}
        <Btn title="Schedule" icon="clock" style={{ marginTop: 14 }} onPress={() => (isTime(sch.t) ? schedule(sch.d + 'T' + sch.t) : toast('Write the time like 15:30.'))} />
      </Sheet>
    </Screen>
  );
}

function EditField({ label, value, onChange, phone, multiline }: { label: string; value: string; onChange: (v: string) => void; phone?: boolean; multiline?: boolean }) {
  const { t } = useApp();
  return (
    <View style={{ backgroundColor: t.field, borderWidth: 1, borderColor: t.dark ? t.line : t.rim, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 11 }}>
      <T w={600} size={12} color={t.muted}>{label}</T>
      <TextInput value={value} onChangeText={(v) => onChange(phone ? v.replace(/[^\d+ ]/g, '').replace(/(?!^)\+/g, '') : v)} keyboardType={phone ? 'phone-pad' : 'default'} multiline={multiline} autoFocus
        style={{ fontFamily: font[500], fontSize: 17, color: t.text, paddingVertical: 2, minHeight: multiline ? 80 : undefined }} />
    </View>
  );
}
