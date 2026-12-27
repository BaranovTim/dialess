import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useApp } from '../../lib/state';
import type { Bundle } from '../../lib/api';
import { phaseOf, pretty, STATUS, statusKey } from '../../lib/format';
import { groups, isAsk, saveGroup, type Group } from '../../lib/groups';
import { Avatar, Btn, Card, Chip, H3, InputBar, Notice, Pill, Row, Screen, Small, Spinner, StatusPill, T, TopBar, Bold } from '../../ui/kit';
import { LimitRows } from '../../screens/call/Draft';

// Up to 3 places called at the same time. Questions come one at a time; you pick the best hold.
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, refreshCalls, toast, t } = useApp();
  const [g, setG] = useState<Group | null>(() => groups()[String(id)] || null);
  const [bundles, setBundles] = useState<Record<string, Bundle>>({});
  const timer = useRef<any>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    clearTimeout(timer.current);
    const gg = groups()[String(id)];
    if (!gg || !api) return;
    setG(gg);
    const follow = gg.picked ? [gg.picked.call, ...(gg.released || [])] : [];
    const ids = [...gg.ids, ...follow];
    const list = await Promise.all(ids.map((x) => api.load(x).catch(() => null)));
    if (!alive.current) return;
    const next: Record<string, Bundle> = {};
    list.forEach((b, i) => { if (b) next[ids[i]] = b; });
    setBundles(next);
    const bs = gg.ids.map((x) => next[x]).filter(Boolean);
    const allDone = bs.length && bs.every((b) => ['result', 'blocked'].includes(phaseOf(b.call)));
    const followOpen = follow.some((x) => !next[x] || phaseOf(next[x].call) !== 'result');
    if (!allDone || followOpen || bs.some((b) => b.call.status === 'draft')) timer.current = setTimeout(load, 800);
  }, [api, id]);
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false; clearTimeout(timer.current); }; }, [load]);

  if (!g) return <Screen header={<TopBar />}><Small>That group is not here any more.</Small></Screen>;
  const bs = g.ids.map((x) => bundles[x]).filter(Boolean);
  const first = bs[0]?.call;
  if (!first) return <Screen><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;
  const phase = bs.every((b) => b.call.status === 'draft') ? 'draft' : bs.every((b) => ['result', 'blocked'].includes(phaseOf(b.call))) ? 'result' : 'live';

  const title = phase === 'draft' ? 'Check before I call ' + bs.length + ' places' : phase === 'live' ? 'Calling ' + bs.length + ' places' : isAsk(first) ? 'What they said' : 'Pick the best one';
  const header = <TopBar title={title} right={phase === 'live' ? <Chip label="End all" icon="phone-off" onPress={async () => { for (const x of g.ids) await api!.end(x).catch(() => {}); }} /> : undefined} />;

  if (phase === 'draft') {
    return (
      <Screen header={header} footer={<><Btn title={'Confirm and call all ' + bs.length} icon="phone" onPress={async () => {
        let started = 0, problem: any = null;
        for (const b of bs) { if (b.call.status !== 'draft') continue; try { await api!.confirm(b.call.id); started += 1; } catch (e) { problem = e; } }
        if (problem) toast(problem.message || 'The call could not be started.');
        if (!started) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); load(); refreshCalls(); }} />
            <Small style={{ textAlign: 'center', marginTop: 8 }}>Nothing is dialled until you confirm.</Small></>}>
        <Small style={{ marginBottom: 12 }}>{first.goal}</Small>
        {bs.map((b) => (
          <Card key={b.call.id} style={{ marginBottom: 10 }}>
            <Row><Avatar name={b.call.business_name || b.call.to_e164} size={36} /><View style={{ flex: 1 }}><T w={700}>{b.call.business_name || pretty(b.call.to_e164)}</T><Small>{pretty(b.call.to_e164)}</Small></View><Pill label="Ready" /></Row>
          </Card>
        ))}
        <H3 style={{ marginTop: 14, marginBottom: 10, marginLeft: 4 }}>Same limits for every place</H3>
        <Card pad={10}><LimitRows c={first} /></Card>
        <Notice icon="shield" style={{ marginTop: 14 }}><T size={13.5}>Each AI says it's an AI and that the call is transcribed. {isAsk(first) ? 'You get every answer side by side.' : <>They <Bold>ask to hold</Bold> a table instead of booking, and you pick the best one. I then book it and tell the others they can release theirs.</>}</T></Notice>
      </Screen>
    );
  }

  // Questions, one at a time
  const qs = bs.filter((b) => b.call.status === 'waiting_for_user').map((b) => ({ call: b.call, q: b.events.filter((e) => e.kind === 'question' && e.meta?.status === 'waiting').pop() }))
    .filter((x) => x.q).sort((a, b2) => ((a.q!.meta.asked_at || a.q!.at) < (b2.q!.meta.asked_at || b2.q!.at) ? -1 : 1));
  const head = qs[0];
  const answer = async (callId: string, text: string) => { await api!.answer(callId, text); load(); };

  const opts: { b: Bundle; o: any }[] = [];
  bs.forEach((b) => { (b.result?.offers || []).forEach((o) => opts.push({ b, o })); if (b.result && !(b.result.offers || []).length) opts.push({ b, o: null }); });
  opts.sort((a, b2) => (b2.o?.within_limits ? 1 : 0) - (a.o?.within_limits ? 1 : 0));

  const pickOne = async (callId: string, offerId: string) => {
    const booked = await api!.callback(callId, { offer_id: offerId });
    const ng: Group = { ...g, picked: { from: callId, call: booked.id }, released: [] };
    for (const x of g.ids) {
      const b = bundles[x];
      if (x === callId || !b || !b.result) continue;
      if ((b.result.offers || []).some((o) => o.within_limits)) {
        const rel = await api!.callback(x, { choice: 'Release the hold politely: we booked a table elsewhere. Thank them.', release: true }).catch(() => null);
        if (rel) ng.released.push(rel.id);
      }
    }
    saveGroup(ng); setG(ng);
    toast('Booking ' + (bundles[callId]?.call.business_name || 'it') + ' and releasing the other tables');
    await refreshCalls();
    router.push(('/call/' + booked.id) as any);
  };

  return (
    <Screen header={header}>
      {head ? (
        <Card ring={t.warn} ringWidth={1.5} style={{ marginBottom: 14 }}>
          <Row><Pill tone="warn" icon="help" label={'Question 1 of ' + qs.length} /><Small style={{ flex: 1 }}>from <T size={13} w={700}>{head.call.business_name}</T></Small></Row>
          <T w={700} size={18} style={{ marginTop: 10 }}>{head.q!.text_user_lang}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 }}>
            {(head.q!.meta.options || []).map((o: string) => <Chip key={o} soft label={o} onPress={() => answer(head.call.id, o)} />)}
          </View>
          <InputBar key={head.q!.id} placeholder="Or type or say your answer…" onSend={(x) => answer(head.call.id, x)} />
        </Card>
      ) : null}

      {phase === 'result' ? (
        <>
          {g.picked ? (
            <>
              <H3 style={{ marginTop: 12, marginBottom: 10, marginLeft: 4 }}>You picked {bundles[g.picked.from]?.call.business_name}</H3>
              {[g.picked.call, ...(g.released || [])].map((x, i) => {
                const b = bundles[x]; if (!b) return null;
                return (
                  <Pressable key={x} onPress={() => router.push(('/call/' + x) as any)}>
                    <Card style={{ marginBottom: 10 }}><Row><View style={{ flex: 1 }}><T w={700}>{(i === 0 ? 'Booking ' : 'Releasing ') + b.call.business_name}</T><Small>{b.result ? b.result.headline : 'On the call now…'}</Small></View><StatusPill call={b.call} /></Row></Card>
                  </Pressable>
                );
              })}
            </>
          ) : null}
          <H3 style={{ marginTop: 12, marginBottom: 10, marginLeft: 4 }}>{g.picked ? 'All answers' : 'What they offered'}</H3>
          {opts.map(({ b, o }, i) => (
            <Card key={i} style={{ marginBottom: 10 }}>
              <Row>
                <Avatar name={b.call.business_name} size={34} />
                <View style={{ flex: 1 }}>
                  <T w={700}>{b.call.business_name}</T>
                  <Small>{o ? (o.label || '') + (b.result?.details?.note ? ' · ' + b.result.details.note : '') : (b.result?.details?.answers || []).map((a: any) => a.question + ': ' + a.answer).join(' · ') || b.result?.details?.summary || ''}</Small>
                </View>
                {!o ? <Pill tone={b.result?.outcome === 'done' ? 'ok' : 'bad'} label={b.result?.status_line || 'No offer'} /> : o.within_limits ? <Pill tone="ok" label="Inside limits" /> : <Pill tone="warn" label="Outside limits" />}
              </Row>
              {o && o.within_limits && !g.picked ? <Btn small title="Book this" icon="check" style={{ marginTop: 12, alignSelf: 'stretch' }} onPress={() => pickOne(b.call.id, o.offer_id)} /> : null}
            </Card>
          ))}
          {!g.picked && opts.some((x) => x.o?.within_limits) ? <Small style={{ textAlign: 'center', marginTop: 6 }}>Tables are held for 30 minutes. When you pick one, I book it and politely release the others.</Small> : null}
        </>
      ) : null}

      {phase === 'result' ? <H3 style={{ marginTop: 18, marginBottom: 10, marginLeft: 4 }}>The calls</H3> : null}
      {bs.map((b) => {
        const c = b.call;
        const waiting = c.status === 'waiting_for_user';
        const heldOk = b.result && (b.result.offers || []).some((o) => o.within_limits);
        const lines = b.events.filter((e) => e.kind === 'turn' || e.kind === 'shield' || e.meta?.type === 'limit_check').slice(-3);
        const sub = b.result ? b.result.headline : waiting ? 'Waiting for your answer' : phaseOf(c) === 'calling' ? (c.status === 'ringing' ? 'Ringing…' : 'Calling…') : 'On the call';
        return (
          <Pressable key={c.id} onPress={() => router.push(('/call/' + c.id) as any)}>
            <Card ring={waiting ? t.warn : null} ringWidth={1.5} style={{ marginBottom: 10 }}>
              <Row>
                <Avatar name={c.business_name || c.to_e164} size={34} />
                <View style={{ flex: 1 }}><T w={700}>{c.business_name || pretty(c.to_e164)}</T><Small numberOfLines={1}>{sub}</Small></View>
                {waiting ? <Pill tone="warn" label="Question" /> : heldOk ? <Pill tone="ok" label="Held" /> : <StatusPill call={c} />}
              </Row>
              <View style={{ marginTop: 10, gap: 4 }}>
                {lines.length ? lines.map((e) => (
                  <T key={e.id} size={13} color={e.kind === 'turn' ? t.text2 : t.muted} numberOfLines={2}>
                    {e.kind === 'turn' ? <T size={13} w={700}>{e.speaker === 'ai' ? 'Dialess: ' : (c.business_name || 'Them') + ': '}</T> : null}{e.text_user_lang || e.text_original}
                  </T>
                )) : <Small>…</Small>}
              </View>
            </Card>
          </Pressable>
        );
      })}

    </Screen>
  );
}
