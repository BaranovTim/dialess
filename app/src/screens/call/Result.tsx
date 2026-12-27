import React, { useState } from 'react';
import { Linking, Modal, Platform, Pressable, Share, View } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useApp, useCallerInfo } from '../../lib/state';
import { Lang } from '../../lib/api';
import { callLang, durText, pendingQuestion, pretty, schedText, whenText } from '../../lib/format';
import { Bold, Btn, Card, Chip, H2, H3, IconBtn, InputBar, Notice, Pill, Row, Screen, Small, Sub, T, TopBar, toneColors } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { EventRow } from './Transcript';
import { addContact, hasContact } from '../../lib/contacts';
import type { ViewProps } from './types';

function Badge({ tone, icon }: { tone: 'ok' | 'warn' | 'bad'; icon: string }) {
  const { t } = useApp();
  const [bg, fg] = toneColors(t, tone);
  return <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={30} color={fg} width={2.4} /></View>;
}
function Hero({ tone, icon, pill, title, sub, big }: { tone: 'ok' | 'warn' | 'bad'; icon: string; pill: string; title: string; sub?: string; big?: boolean }) {
  const m = big ? /^(.{3,26}), (\d{1,2}:\d{2}.{0,12})$/.exec(title) : null;
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingVertical: 18 }}>
      <Badge tone={tone} icon={icon} />
      <Pill tone={tone} label={pill} />
      {big ? <T w={800} size={36} style={{ textAlign: 'center', lineHeight: 40, letterSpacing: -1 }}>{m ? m[1] + '\n' + m[2] : title}</T> : <H2 style={{ textAlign: 'center' }}>{title}</H2>}
      {sub ? <Sub style={{ textAlign: 'center' }}>{sub}</Sub> : null}
    </View>
  );
}
function Checks({ list }: { list: { label: string; ok: boolean }[] }) {
  const { t } = useApp();
  return <>{list.map((l, i) => (
    <Row key={i} gap={10} style={{ alignItems: 'flex-start', marginTop: i ? 10 : 0 }}>
      <Icon name={l.ok ? 'check' : 'alert'} size={18} color={l.ok ? t.ok : t.warn} width={2.3} /><T style={{ flex: 1 }}>{l.label}</T>
    </Row>
  ))}</>;
}

// What they answered, question by question (calls that ask for prices, opening hours, …).
function Answers({ list }: { list?: { question: string; answer: string }[] }) {
  const { t } = useApp();
  const rows = (list || []).filter((a) => a && a.answer);
  if (!rows.length) return null;
  return (
    <Card style={{ marginTop: 18 }}>
      <H3 style={{ marginBottom: 4 }}>What they said</H3>
      {rows.map((a, i) => (
        <Row key={i} gap={16} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
          <Small style={{ flex: 1 }}>{a.question}</Small><T w={700} style={{ flexShrink: 1, textAlign: 'right' }}>{a.answer}</T>
        </Row>
      ))}
    </Card>
  );
}

export function ResultView({ b, reload }: ViewProps) {
  const { api, refreshCalls, toast, t } = useApp();
  const { showOriginal } = useCallerInfo();
  const c = b.call, r = b.result;
  const [pick, setPick] = useState<string | null>(null);
  const [showTr, setShowTr] = useState(true);
  const [phrase, setPhrase] = useState(false);
  const go = async (body: any) => { const nc = await api!.callback(c.id, body); await refreshCalls(); router.replace(('/call/' + nc.id) as any); };

  const transcript = (
    <Card style={{ marginTop: 14 }}>
      <Row>
        <View style={{ flex: 1 }}><H3>Call</H3><T w={600} style={{ marginTop: 4 }}>{c.duration_s != null ? durText(c.duration_s) + ' · ' : ''}{whenText(c.started_at || c.created_at)}</T></View>
        {b.events.length ? <Chip soft label={showTr ? 'Hide' : 'Transcript'} icon={showTr ? 'x' : 'msg'} onPress={() => setShowTr(!showTr)} /> : null}
      </Row>
      {showTr ? <View style={{ marginTop: 12 }}>{b.events.map((e) => <EventRow key={e.id} e={e} c={c} showOriginal={showOriginal} />)}</View> : null}
      <View style={{ height: 1, backgroundColor: t.line, marginVertical: 12 }} />
      <Row gap={6}><Icon name="lock" size={14} color={t.muted} /><Small>Only the text is kept. No audio was recorded.</Small></Row>
    </Card>
  );
  const header = <TopBar left="x" onLeft={() => router.replace('/')} right={c.parent_call_id ? <Chip soft label="Earlier call" onPress={() => router.push(('/call/' + c.parent_call_id) as any)} /> : undefined} />;

  if (!r) return <Screen header={header}><Hero tone="warn" icon="help" pill="No result" title="No result was saved for this call" />{transcript}</Screen>;
  const d = r.details || {};
  // The result as plain text, to send to someone.
  const share = () => Share.share({
    message: [d.business || c.business_name, r.headline, [d.provider, d.note, d.address].filter(Boolean).join(' · '),
      ...(d.answers || []).map((a: any) => a.question + ': ' + a.answer), d.summary, pretty(c.to_e164)].filter(Boolean).join('\n'),
  }).catch(() => {});
  // A new request with the same words, place and number. Nothing is dialled until the new card is confirmed.
  const callAgain = () => router.dismissTo({ pathname: '/', params: {
    text: String(c.request_text || c.goal || '').replace(/\s*Answers:[\s\S]*$/, ''), to: pretty(c.to_e164), biz: c.business_name || '', again: String(Date.now()),
  } });

  if (r.outcome === 'done') {
    const sub = [[d.provider, d.business || c.business_name].filter(Boolean).join(' · '), d.note].filter(Boolean).join('\n');
    return (
      <Screen header={header} footer={<Btn title="Done" onPress={() => router.replace('/')} />}>
        <Hero tone="ok" icon="check" pill={r.status_line || 'Done'} title={r.headline} sub={sub} big />
        <Row gap={10}>
          {calendarUrl(d, c.business_name) ? <Btn small kind="secondary" icon="cal" title="Add to calendar" style={{ flex: 1, alignSelf: 'auto' }} onPress={() => {
            Linking.openURL(calendarUrl(d, c.business_name)!).catch(() => toast('Could not open the calendar'));
          }} /> : null}
          <AddContactBtn name={d.business || c.business_name || ''} number={c.to_e164} />
        </Row>
        <Row gap={10} style={{ marginTop: 10 }}>
          <Btn small kind="secondary" icon="send" title="Share" style={{ flex: 1, alignSelf: 'auto' }} onPress={share} />
          <Btn small kind="secondary" icon="refresh" title="Call again" style={{ flex: 1, alignSelf: 'auto' }} onPress={callAgain} />
        </Row>
        <Answers list={d.answers} />
        {d.summary ? <Sub style={{ textAlign: 'center', marginTop: 18 }}>{d.summary}</Sub> : null}
        {r.limit_checks?.length ? <Card style={{ marginTop: 18 }}><H3 style={{ marginBottom: 12 }}>Checked against your limits</H3><Checks list={r.limit_checks} /></Card> : null}
        {transcript}
      </Screen>
    );
  }

  const pq = pendingQuestion(b);
  if (r.outcome === 'needs_ok' && pq) {
    const held = (r.offers || []).find((o) => o.within_limits);
    const answerLater = (text: string) => {
      const choice = 'They asked: "' + (pq.text_user_lang || '') + '". My answer: ' + text + '.' + (held ? ' Then book ' + held.label + '.' : '');
      toast('Calling them back with your answer');
      return go({ choice: choice.slice(0, 300), answer: text });
    };
    return (
      <Screen header={header}>
        <Hero tone="warn" icon="bell" pill="Waiting for your answer" title={r.headline || 'They asked something only you can answer'} sub={'You were away, so I said "I\'ll check and call you back". Nothing is lost.'} />
        {held || r.hold_until ? (
          <Notice tone="warn" icon="clock"><T size={13.5}>{held ? <Bold>{String(held.label || '').split(' · ').slice(0, 2).join(' · ')}</Bold> : 'They hold the offer'}{held ? ' is held for you' : ''}{r.hold_until ? <> until <Bold>{String(r.hold_until).replace(/^until /i, '')}</Bold></> : null}.</T></Notice>
        ) : null}
        <Card style={{ marginTop: 14 }}>
          <H3 style={{ marginBottom: 8 }}>{c.business_name || 'They'} asked</H3>
          <T w={700} size={19}>{pq.text_user_lang}</T>
          {showOriginal && pq.text_original ? <Small style={{ fontStyle: 'italic', marginTop: 4 }}>{pq.text_original}</Small> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 14 }}>
            {(pq.meta.options || []).filter((o: string) => !/don.?t know/i.test(o)).map((o: string) => <Chip key={o} label={o} onPress={() => answerLater(o)} />)}
          </View>
          <InputBar placeholder="Or type or say your answer…" onSend={answerLater} />
        </Card>
        <Small style={{ textAlign: 'center', marginTop: 12 }}>When you answer, I call them back right away with your answer and finish the booking.</Small>
        {transcript}
      </Screen>
    );
  }

  if (r.outcome === 'needs_ok') {
    const offs = r.offers || [];
    return (
      <Screen header={header} footer={
        <>
          <Btn title="Call back and book it" icon="phone" disabled={!pick} onPress={() => go({ offer_id: pick! })} />
          <Small style={{ textAlign: 'center', marginTop: 8 }}>Same number, same limits, plus your choice.</Small>
        </>
      }>
        <Hero tone="warn" icon="clock" pill={r.status_line || 'Needs your OK'} title={r.headline} sub={d.summary || 'I said "I\'ll check and call back". Nothing is booked yet.'} />
        {r.hold_until ? <Notice tone="warn" icon="clock"><T size={13.5}>They will hold the offer until <Bold>{String(r.hold_until).replace(/^until /i, '')}</Bold>. After that it may be gone.</T></Notice> : null}
        <H3 style={{ marginTop: 22, marginBottom: 10, marginLeft: 4 }}>What should I say?</H3>
        {offs.map((o) => {
          const parts = String(o.label || '').split(' · ');
          const sel = pick === o.offer_id;
          return (
            <Pressable key={o.offer_id} onPress={() => setPick(o.offer_id)}>
              <Card ring={sel ? t.text : null} style={{ marginBottom: 10 }}>
                <Row>
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: sel ? t.text : t.surface3, alignItems: 'center', justifyContent: 'center' }}>
                    {sel ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.text }} /> : null}
                  </View>
                  <View style={{ flex: 1 }}><T w={700}>{parts[0]}</T>{parts.length > 1 ? <Small>{parts.slice(1).join(' · ')}</Small> : null}</View>
                  {o.within_limits ? <Pill tone="ok" label="Inside your limits" /> : <Pill tone="warn" label={o.tag || (o.fee_eur ? '+$' + o.fee_eur + ' fee' : 'Outside your limits')} />}
                </Row>
              </Card>
            </Pressable>
          );
        })}
        <View style={{ marginTop: 4 }}><InputBar placeholder="Something else? e.g. ‘any weekday after 15:00’" icon="phone" onSend={(text) => go({ choice: text })} /></View>
        {transcript}
      </Screen>
    );
  }

  if (r.outcome === 'unsure') {
    const uf = r.unsure_fields || [];
    const what = uf.map((f) => f.field + (f.options?.length ? ' (' + f.options.join(' or ') + ')' : '')).join(', ');
    return (
      <Screen header={header} footer={
        <>
          <Row gap={10}>
            <Pressable onPress={async () => { try { await api!.markDone(c.id); toast('Marked as done'); refreshCalls(); await reload(); } catch (e: any) { toast(e?.message || 'Could not change it.'); } }}
              style={({ pressed }) => ({ flex: 1, height: 54, borderRadius: 999, backgroundColor: t.ok, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.8 : 1 })}>
              <Icon name="check" size={18} color="#fff" /><T w={700} color="#fff">All good</T>
            </Pressable>
            <Pressable onPress={() => { toast('Kept as unsure'); router.replace('/'); }}
              style={({ pressed }) => ({ flex: 1, height: 54, borderRadius: 999, backgroundColor: t.warnSoft, borderWidth: 1, borderColor: t.warn, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.8 : 1 })}>
              <Icon name="help" size={18} color={t.text} /><T w={700}>Keep as unsure</T>
            </Pressable>
          </Row>
          <Btn title="Call again to confirm" icon="phone" kind="secondary" style={{ marginTop: 10 }} onPress={() => go({ choice: 'Please confirm the booking details' + (what ? ': ' + what : '') })} />
        </>
      }>
        <Hero tone="warn" icon="help" pill={r.status_line || 'Unsure · please check'} title={r.headline} sub={d.summary || 'I could not confirm everything. I won\'t guess.'} big />
        {d.answers?.length ? <View style={{ marginBottom: 12, marginTop: -18 }}><Answers list={d.answers} /></View> : null}
        {uf.some((f) => f.evidence_original || f.evidence_user_lang) ? (
          <Card style={{ marginBottom: 12 }}>
            <H3 style={{ marginBottom: 10 }}>Where it was unclear</H3>
            {uf.map((f, i) => (
              <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: t.warn, paddingLeft: 12 }}>
                {f.evidence_original ? <Small style={{ fontStyle: 'italic' }}>"{f.evidence_original}"</Small> : null}
                {f.evidence_user_lang ? <T>{f.evidence_user_lang}</T> : null}
              </View>
            ))}
          </Card>
        ) : null}
        <Card>
          <Checks list={[...(r.limit_checks || []), ...uf.map((f) => ({ ok: false, label: f.field + (f.options?.length ? ': ' + f.options.join(' or ') : ': not confirmed') }))]} />
        </Card>
        {transcript}
      </Screen>
    );
  }

  const phrases = Lang.phrases(callLang(c));
  const f = r.failure || ({} as any);
  const opt = (icon: string, title: string, sub: string, onPress: () => any) => (
    <Pressable onPress={onPress}>
      <Card style={{ marginBottom: 10 }}><Row><Icon name={icon} color={t.text2} /><View style={{ flex: 1 }}><T w={700}>{title}</T><Small>{sub}</Small></View><Icon name="chev" color={t.muted} /></Row></Card>
    </Pressable>
  );
  return (
    <Screen header={header}>
      <Hero tone="bad" icon="phone-off" pill={r.status_line || 'Not done · nothing changed'} title={r.headline || 'The call didn\'t work'} sub={f.detail || d.summary || 'Nothing changed.'} />
      <H3 style={{ marginBottom: 10, marginLeft: 4 }}>What now?</H3>
      {f.reason === 'caller_blocked' ? opt('phone', 'Call from the Dialess number', 'You confirm the card first', async () => { await api!.retry(c.id, undefined, true); refreshCalls(); await reload(); }) : null}
      {opt('refresh', 'Try again', f.reason === 'caller_blocked' ? 'Shows your number again' : 'Another person may answer', async () => { await api!.retry(c.id); refreshCalls(); await reload(); })}
      {opt('clock', 'Try again in 15 minutes', 'I call by myself then, with the same limits', async () => {
        try {
          const nc = await api!.retry(c.id, 15);
          toast('Scheduled. I\'ll call ' + (nc.business_name || 'them') + ' ' + schedText(nc.scheduled_for!) + '.');
          refreshCalls(); await reload();
        } catch (e: any) { toast(e?.message || 'Could not plan the call.'); }
      })}
      {opt('msg', 'Get a phrase card to call yourself', 'What to say in ' + (callLang(c) === 'lt' ? 'Lithuanian' : 'their language'), () => setPhrase(true))}
      {opt('copy', 'Copy their number', pretty(c.to_e164), async () => { await Clipboard.setStringAsync(c.to_e164); toast('Number copied'); })}
      {opt('phone', 'Call them yourself', pretty(c.to_e164), () => Linking.openURL('tel:' + c.to_e164))}
      {transcript}
      <Modal visible={phrase} transparent animationType="fade" onRequestClose={() => setPhrase(false)}>
        <Pressable onPress={() => setPhrase(false)} style={{ flex: 1, backgroundColor: t.scrim, justifyContent: 'center', padding: 20 }}>
          <Card pad={20} kind="thick">
            <H2>What to say</H2>
            <Sub style={{ marginTop: 6, marginBottom: 14 }}>Call {pretty(c.to_e164)} and read this out.</Sub>
            <T w={700} size={18}>{phrases[0]} {(c.agent_notes as any)?.opening_lt || c.goal_lt || c.goal}</T>
            <Small style={{ marginTop: 6 }}>Hello! {c.goal}</Small>
            <View style={{ height: 1, backgroundColor: t.line, marginVertical: 12 }} />
            <T w={600}>{phrases[1]}</T><Small>Can you repeat that more slowly?</Small>
            <T w={600} style={{ marginTop: 10 }}>{phrases[2]}</T><Small>Thank you, goodbye!</Small>
            <Btn title="Close" style={{ marginTop: 16 }} onPress={() => setPhrase(false)} />
          </Card>
        </Pressable>
      </Modal>
    </Screen>
  );
}

// Saves who was called to the Dialess saved numbers, to pick on the next call.
function AddContactBtn({ name, number }: { name: string; number: string }) {
  const { toast } = useApp();
  const [saved, setSaved] = useState(() => hasContact(number));
  if (!number) return null;
  return saved
    ? <Btn small kind="secondary" icon="check" title="In your contacts" style={{ flex: 1, alignSelf: 'auto' }} disabled />
    : <Btn small kind="secondary" icon="user" title="Add to contacts" style={{ flex: 1, alignSelf: 'auto' }} onPress={() => { addContact(name, number); setSaved(true); toast('Saved to your contacts'); }} />;
}

// Opens Google Calendar's "new event" page prefilled (works without calendar permissions),
// in the business's time zone. Null when no date was agreed, so the button is hidden.
export function calendarUrl(d: any, businessName?: string | null): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/.exec(String(d?.start_local || ''));
  if (!m) return null;
  const p = (x: number) => String(x).padStart(2, '0');
  const s = m[1] + m[2] + m[3] + 'T' + p(+m[4]!) + m[5] + '00';
  const end = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]! + 30));
  const e = end.getUTCFullYear() + p(end.getUTCMonth() + 1) + p(end.getUTCDate()) + 'T' + p(end.getUTCHours()) + p(end.getUTCMinutes()) + '00';
  const details = [d.provider, d.note, d.summary].filter(Boolean).join(' - ');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(d.business || businessName || 'Appointment') +
    '&dates=' + s + '/' + e + '&ctz=' + encodeURIComponent(d.timezone || 'Europe/Vilnius') +
    (details ? '&details=' + encodeURIComponent(details) : '') + (d.address ? '&location=' + encodeURIComponent(d.address) : '');
}
