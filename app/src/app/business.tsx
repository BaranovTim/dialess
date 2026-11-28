// Dialess for business on the phone: the AI receptionist's status, its inbox (messages and
// booking requests) and the call log with transcripts. The full setup (hours, languages,
// knowledge) lives on the website; the quick settings a business changes often are here too.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { useApp } from '../lib/state';
import { useSession } from '../lib/useSession';
import type { BusinessView, ReceptionCall, ReceptionRequest } from '../lib/api';
import { durText, pretty, whenText } from '../lib/format';
import { Bubble, Btn, Card, Field, H2, H3, ListGroup, ListItem, Notice, Pill, Row, Screen, Seg, Sheet, Small, Spinner, Sub, Switch, T, TopBar } from '../ui/kit';
import { Icon } from '../ui/icons';

const SETUP_URL = 'https://www.dialess.live/#/business/setup';
type Tone = 'ok' | 'warn' | 'bad' | 'info';
const OUTCOME: Record<string, [Tone, string]> = {
  answered: ['ok', 'Answered'], transferred: ['ok', 'Transferred'], message: ['warn', 'Message'], booking: ['warn', 'Booking request'],
  missed: ['bad', 'Missed'], short: ['info', 'Hung up'], spam: ['info', 'Spam'],
};
const outcomePill = (c: ReceptionCall) => {
  if (c.status === 'in_call' || c.status === 'transferring') return <Pill tone="info" label={c.status === 'in_call' ? 'On the call' : 'Transferring'} live />;
  const o = OUTCOME[c.outcome || ''];
  return o ? <Pill tone={o[0]} label={o[1]} /> : <Pill tone="info" label="Ended" />;
};

export default function Business() {
  const s = useSession();
  const { api, profile, setProfile, toast, t } = useApp();
  const [tab, setTab] = useState<'overview' | 'inbox' | 'calls'>('overview');
  const [view, setView] = useState<BusinessView | null>(null);
  const [reqs, setReqs] = useState<ReceptionRequest[]>([]);
  const [allReqs, setAllReqs] = useState(false);
  const [calls, setCalls] = useState<ReceptionCall[]>([]);
  const [open, setOpen] = useState<{ call: ReceptionCall; requests: ReceptionRequest[] } | null>(null);
  const [sheet, setSheet] = useState<null | 'quick' | 'switch'>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const isBiz = profile?.account_type === 'business';

  const load = useCallback(async () => {
    if (!api || !isBiz) return;
    try {
      const [v, r, c] = await Promise.all([api.business(), api.bizRequests(allReqs ? 'all' : 'open'), api.bizCalls(50)]);
      setView(v); setReqs(r); setCalls(c); setErr(null);
    } catch (e: any) { setErr(e.message); }
  }, [api, isBiz, allReqs]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  // While a call is live, refresh every few seconds so it lands in the log when it ends.
  const liveNow = calls.some((c) => c.status === 'in_call' || c.status === 'transferring');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (liveNow) timer.current = setInterval(load, 3000);
    return () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  }, [liveNow, load]);

  if (s === 'welcome') return <Redirect href="/welcome" />;
  if (s === 'loading' || !profile) return <Screen header={<TopBar title="Receptionist" />}><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;

  if (!isBiz) return <Pitch onSwitched={(p) => { setProfile(p); }} />;

  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const b = view?.business;
  const newCount = view?.counts.new_requests || 0;

  const toggle = async () => {
    if (!b) return;
    try { setView(await api!.saveBusiness({ receptionist_on: !b.receptionist_on })); toast(b.receptionist_on ? 'Receptionist off' : 'Receptionist on'); }
    catch (e: any) { toast(e.message); }
  };
  const setReq = async (q: ReceptionRequest, status: ReceptionRequest['status'], msg: string) => {
    try { await api!.setRequest(q.id, status); toast(msg); load(); } catch (e: any) { toast(e.message); }
  };
  const openCall = async (id: string) => {
    try { setOpen(await api!.bizCall(id)); } catch (e: any) { toast(e.message); }
  };

  const reqCard = (q: ReceptionRequest) => {
    const done = q.status !== 'new';
    const tone: Tone = q.status === 'confirmed' || q.status === 'done' ? 'ok' : q.status === 'declined' ? 'bad' : 'warn';
    const label = q.status === 'new' ? (q.kind === 'booking' ? 'Booking request' : 'Message') : q.status === 'confirmed' ? 'Confirmed' : q.status === 'declined' ? 'Declined' : 'Done';
    return (
      <Card key={q.id} style={{ marginBottom: 10 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <T w={700} size={16}>{q.caller_name || pretty(q.caller_phone) || 'Unknown caller'}</T>
            <Small>{(q.caller_name && q.caller_phone ? pretty(q.caller_phone) + ' · ' : '') + whenText(q.created_at)}</Small>
          </View>
          <Pill tone={tone} label={label} icon={done && tone === 'ok' ? 'check' : undefined} />
        </Row>
        {q.urgent ? <Pill tone="bad" label="Urgent" icon="alert" /> : null}
        <Sub style={{ marginTop: 10 }}>{q.text}</Sub>
        {q.kind === 'booking' && q.wanted_text ? <Small style={{ marginTop: 6 }}>Wants: {q.wanted_text}</Small> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {!done && q.kind === 'booking' ? <Btn small title="Confirmed" icon="check" onPress={() => setReq(q, 'confirmed', 'Marked as confirmed')} /> : null}
          {!done && q.kind === 'booking' ? <Btn small kind="secondary" title="Decline" onPress={() => setReq(q, 'declined', 'Marked as declined')} /> : null}
          {!done && q.kind === 'message' ? <Btn small title="Done" icon="check" onPress={() => setReq(q, 'done', 'Marked as done')} /> : null}
          {done ? <Btn small kind="secondary" title="Reopen" onPress={() => setReq(q, 'new', 'Moved back to the inbox')} /> : null}
          {q.caller_phone ? <Btn small kind="secondary" title="Call back" icon="phone" onPress={() => Linking.openURL('tel:' + q.caller_phone)} /> : null}
          {q.call_id ? <Btn small kind="secondary" title="Transcript" icon="msg" onPress={() => openCall(q.call_id!)} /> : null}
        </View>
      </Card>
    );
  };

  const callRow = (c: ReceptionCall) => (
    <ListItem key={c.id} title={c.caller_name || pretty(c.from_e164) || 'Hidden number'}
      sub={[c.topic || c.summary || '', whenText(c.started_at) + (c.duration_s ? ' · ' + durText(c.duration_s) : '')].filter(Boolean).join('\n')}
      right={outcomePill(c)} onPress={() => openCall(c.id)} />
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<TopBar title={b?.name || profile.business_name || 'Receptionist'} />}>
        <Seg value={tab} onChange={setTab} options={[['overview', 'Overview'], ['inbox', newCount ? 'Inbox · ' + newCount : 'Inbox'], ['calls', 'Calls']]} />
        <RefreshHint refreshing={refreshing} onRefresh={refresh} />
        {err ? <Notice tone="bad" icon="alert" style={{ marginTop: 14 }}>{err}</Notice> : null}
        {!view && !err ? <View style={{ marginTop: 80, alignItems: 'center' }}><Spinner /></View> : null}

        {view && b && tab === 'overview' ? (
          <>
            <Card style={{ marginTop: 16 }}>
              <Row>
                <View style={{ flex: 1 }}>
                  <H3>AI receptionist</H3>
                  <Small>{view.live ? (view.open_now ? 'Answering calls now' : 'Answering calls · you are closed now') : b.receptionist_on ? 'On, but it needs a number' : 'Off. Calls are not answered by the AI.'}</Small>
                </View>
                {view.live ? <Pill tone="ok" label="On" icon="check" /> : <Pill tone="info" label="Off" />}
              </Row>
              <ListGroup style={{ marginTop: 14 }}>
                <ListItem icon="phone" title="Answer my calls" right={<Switch on={b.receptionist_on} />} onPress={toggle} />
              </ListGroup>
            </Card>

            {view.gaps.length ? (
              <Notice tone="warn" icon="alert" style={{ marginTop: 12 }}>
                {'Before it can answer:\n' + view.gaps.map((g) => '• ' + g).join('\n')}
              </Notice>
            ) : null}

            <H3 style={{ marginTop: 22, marginBottom: 10, marginLeft: 4 }}>Your number</H3>
            {b.phone_e164 ? (
              <ListGroup>
                <ListItem icon="phone" title={view.number_pretty || pretty(b.phone_e164)} sub="Give this number out, or forward your own number to it."
                  right={<Pill tone="ok" label="Yours" icon="check" />} />
                <ListItem icon="refresh" title="Forward your existing number" sub="Dial a short code on your phone so missed or all calls go to the receptionist."
                  right={<Icon name="chev" size={16} color={t.muted} />} onPress={() => Alert.alert('Forward your calls',
                    'On your business phone, dial:\n\n**61*' + b.phone_e164 + '# when you don\'t answer\n**67*' + b.phone_e164 + '# when you are busy\n**62*' + b.phone_e164 + '# when your phone is off\n**21*' + b.phone_e164 + '# all calls\n\nTo stop forwarding, dial ##002#.')} />
              </ListGroup>
            ) : (
              <Card>
                <Sub>Callers reach your receptionist on its own phone number. {view.pricing.text}</Sub>
                <Btn title="Get my number" icon="phone" style={{ marginTop: 12 }} disabled={!view.numbers_available} onPress={async () => {
                  try { setView(await api!.bizNumber()); toast('Your number is ready'); } catch (e: any) { toast(e.message); }
                }} />
                {!view.numbers_available ? <Small style={{ marginTop: 8 }}>No numbers are free right now. Write to hello@dialess.live and we set one up for you.</Small> : null}
              </Card>
            )}

            <H3 style={{ marginTop: 22, marginBottom: 10, marginLeft: 4 }}>This week</H3>
            <Row gap={10}>
              <Stat n={view.counts.calls_today} label="Calls today" />
              <Stat n={view.counts.calls_week} label="This week" />
              <Stat n={newCount} label="To handle" warn={newCount > 0} />
            </Row>

            {calls.length ? (
              <>
                <H3 style={{ marginTop: 22, marginBottom: 10, marginLeft: 4 }}>Latest calls</H3>
                <ListGroup>{calls.slice(0, 3).map(callRow)}</ListGroup>
              </>
            ) : null}

            <H3 style={{ marginTop: 22, marginBottom: 10, marginLeft: 4 }}>Settings</H3>
            <ListGroup>
              <ListItem icon="edit" title="Quick settings" sub="Greeting, transfer number, messages and bookings" right={<Icon name="chev" size={16} color={t.muted} />} onPress={() => setSheet('quick')} />
              <ListItem icon="settings" title="Full setup" sub="Opening hours, languages and what the AI knows, on dialess.live" right={<Icon name="chev" size={16} color={t.muted} />} onPress={() => Linking.openURL(SETUP_URL)} />
              <ListItem icon="euro" title="Balance" sub={view.balance_text + ' · ' + view.pricing.text} />
            </ListGroup>
            {api?.simulate ? <Btn kind="secondary" icon="play" title="Try a test call" style={{ marginTop: 16 }} onPress={async () => {
              try { await api!.bizSimulate(); toast('A test caller is on the line'); setTab('calls'); load(); } catch (e: any) { toast(e.message); }
            }} /> : null}
          </>
        ) : null}

        {view && tab === 'inbox' ? (
          <View style={{ marginTop: 16 }}>
            <Seg value={allReqs ? 'all' : 'open'} onChange={(v) => setAllReqs(v === 'all')} options={[['open', 'To handle'], ['all', 'All']]} />
            <View style={{ height: 12 }} />
            {reqs.length ? reqs.map(reqCard) : (
              <Card><Row><Icon name="check" color={t.ok} /><Sub style={{ flex: 1 }}>{allReqs ? 'No messages or booking requests yet.' : 'Nothing to handle. New messages and booking requests from callers show up here.'}</Sub></Row></Card>
            )}
          </View>
        ) : null}

        {view && tab === 'calls' ? (
          <View style={{ marginTop: 16 }}>
            {calls.length ? <ListGroup>{calls.map(callRow)}</ListGroup> : <Card><Sub>No calls yet. Calls the receptionist answers show up here with a summary and a transcript.</Sub></Card>}
          </View>
        ) : null}

        <Sheet visible={!!open} onClose={() => setOpen(null)} title={open ? open.call.caller_name || pretty(open.call.from_e164) || 'Call' : 'Call'}>
          {open ? <CallDetail data={open} onDelete={() => Alert.alert('Delete this call?', 'The summary and transcript are removed for good.', [
            { text: 'Keep it', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => api!.deleteBizCall(open.call.id).then(() => { setOpen(null); toast('Call deleted'); load(); }).catch((e) => toast(e.message)) },
          ])} /> : null}
        </Sheet>
        {b ? <QuickSettings visible={sheet === 'quick'} onClose={() => setSheet(null)} view={view!} onSaved={(v) => { setView(v); setSheet(null); toast('Saved'); }} /> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function RefreshHint({ refreshing, onRefresh }: { refreshing: boolean; onRefresh: () => void }) {
  const { t } = useApp();
  return (
    <Pressable onPress={onRefresh} style={{ alignSelf: 'flex-end', marginTop: 10, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
      {refreshing ? <Spinner /> : <Icon name="refresh" size={14} color={t.muted} />}
      <Small>Refresh</Small>
    </Pressable>
  );
}

function Stat({ n, label, warn }: { n: number; label: string; warn?: boolean }) {
  const { t } = useApp();
  return (
    <Card style={{ flex: 1 }} pad={14}>
      <T w={700} size={24} color={warn ? t.warn : t.text}>{n}</T>
      <Small>{label}</Small>
    </Card>
  );
}

function CallDetail({ data, onDelete }: { data: { call: ReceptionCall; requests: ReceptionRequest[] }; onDelete: () => void }) {
  const c = data.call;
  return (
    <View>
      <Row>{outcomePill(c)}<Small style={{ flex: 1 }}>{whenText(c.started_at) + (c.duration_s ? ' · ' + durText(c.duration_s) : '')}</Small></Row>
      {c.summary ? <Card style={{ marginTop: 12 }}><T w={600}>{c.summary}</T></Card> : null}
      {data.requests.map((q) => <Notice key={q.id} tone="warn" icon={q.kind === 'booking' ? 'cal' : 'msg'} style={{ marginTop: 10 }}>{(q.kind === 'booking' ? 'Booking request: ' : 'Message: ') + q.text}</Notice>)}
      {c.transcript?.length ? <H3 style={{ marginTop: 18, marginBottom: 6 }}>Transcript</H3> : <Small style={{ marginTop: 14 }}>No transcript for this call.</Small>}
      {(c.transcript || []).map((l, i) => (
        <Bubble key={i} who={l.speaker === 'ai' ? 'AI receptionist' : l.speaker === 'staff' ? 'Your team' : c.caller_name || 'Caller'} ai={l.speaker === 'ai'} name={c.caller_name || 'Caller'}
          text={l.translated || l.original} orig={l.translated ? l.original : null} />
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
        {c.from_e164 ? <Btn small kind="secondary" title="Call back" icon="phone" onPress={() => Linking.openURL('tel:' + c.from_e164)} /> : null}
        <Btn small kind="secondary" title="Delete" icon="trash" onPress={onDelete} />
      </View>
    </View>
  );
}

function QuickSettings({ visible, onClose, view, onSaved }: { visible: boolean; onClose: () => void; view: BusinessView; onSaved: (v: BusinessView) => void }) {
  const { api, toast } = useApp();
  const b = view.business;
  const [name, setName] = useState(b.name);
  const [greeting, setGreeting] = useState(b.greeting);
  const [transfer, setTransfer] = useState(b.transfer_phone || '');
  const [when, setWhen] = useState(b.transfer_when);
  const [msgs, setMsgs] = useState(b.take_messages);
  const [books, setBooks] = useState(b.take_bookings);
  const [push, setPush] = useState(b.notify_push);
  useEffect(() => {
    if (!visible) return;
    setName(b.name); setGreeting(b.greeting); setTransfer(b.transfer_phone || ''); setWhen(b.transfer_when);
    setMsgs(b.take_messages); setBooks(b.take_bookings); setPush(b.notify_push);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet visible={visible} onClose={onClose} title="Quick settings">
      <Field label="Business name" value={name} onChangeText={setName} />
      <View style={{ height: 12 }} />
      <Field label="After it says it is an AI, it says" value={greeting} onChangeText={setGreeting} placeholder="How can I help you?" />
      <Small style={{ marginTop: 6 }}>It always starts with: {view.first_message.split('. ')[0] + '.'}</Small>
      <View style={{ height: 16 }} />
      <Field label="Transfer hard calls to" value={transfer} onChangeText={setTransfer} keyboardType="phone-pad" placeholder="+370 612 34 567" />
      <View style={{ height: 10 }} />
      <Seg value={when} onChange={setWhen} options={[['open', 'When open'], ['always', 'Any time'], ['never', 'Never']]} />
      <ListGroup style={{ marginTop: 16 }}>
        <ListItem icon="msg" title="Take messages" right={<Switch on={msgs} />} onPress={() => setMsgs(!msgs)} />
        <ListItem icon="cal" title="Take booking requests" sub="You confirm each one yourself" right={<Switch on={books} />} onPress={() => setBooks(!books)} />
        <ListItem icon="bell" title="Notify me" sub="A notification for each message, booking or missed call" right={<Switch on={push} />} onPress={() => setPush(!push)} />
      </ListGroup>
      <Btn title="Save" style={{ marginTop: 18 }} onPress={async () => {
        try {
          onSaved(await api!.saveBusiness({ name: name.trim(), greeting: greeting.trim(), transfer_phone: transfer.trim() || null, transfer_when: when, take_messages: msgs, take_bookings: books, notify_push: push }));
        } catch (e: any) { toast(e.message); }
      }} />
    </Sheet>
  );
}

function Pitch({ onSwitched }: { onSwitched: (p: any) => void }) {
  const { api, toast, profile } = useApp();
  const [name, setName] = useState(profile?.business_name || '');
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<TopBar title="Receptionist" />}>
        <H2 style={{ marginTop: 10 }}>An AI receptionist for your business</H2>
        <Sub style={{ marginTop: 10 }}>It answers your calls from what you tell it, takes messages and booking requests, and passes hard calls to a real person. It always says it is an AI first, and it never takes payments or ID numbers.</Sub>
        <ListGroup style={{ marginTop: 18 }}>
          <ListItem icon="phone" title="Answers every call" sub="In Lithuanian, English, Russian and more" />
          <ListItem icon="users" title="Transfers hard calls" sub="To your own phone, during your opening hours" />
          <ListItem icon="msg" title="Inbox and call log" sub="Messages, booking requests, summaries and transcripts" />
        </ListGroup>
        <Card style={{ marginTop: 18 }}>
          <Field label="Business name" value={name} onChangeText={setName} placeholder="Baltic Cuts" autoCapitalize="words" />
          <Btn title="Switch to a business account" icon="brief" style={{ marginTop: 12 }} onPress={async () => {
            if (!name.trim()) return toast('Add the name of your business.');
            try { const r = await api!.setAccountType('business', name.trim()); onSwitched(r.profile); toast('Business account ready'); } catch (e: any) { toast(e.message); }
          }} />
          <Small style={{ marginTop: 8 }}>You can still make your own calls. Switch back any time in Settings.</Small>
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}
