// Balance: what is left, top-ups through Stripe Checkout, and every charge and top-up.
import React, { useCallback, useState } from 'react';
import { AppState, Pressable, TextInput, View } from 'react-native';
import { font } from '../ui/theme';
import { Redirect, router, useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import { useApp } from '../lib/state';
import { useSession } from '../lib/useSession';
import { whenText } from '../lib/format';
import type { Billing } from '../lib/api';
import { Btn, Card, H3, ListGroup, ListItem, Notice, Row, Screen, Small, Spinner, T, TopBar, tap, Bold } from '../ui/kit';
import { Glass } from '../ui/glass';
import { money } from '../ui/balance';

const KIND_ICON: Record<string, string> = { welcome: 'check', topup: 'plus', call: 'phone', refund: 'back', adjust: 'euro' };

export default function Balance() {
  const s = useSession();
  const { api, t, toast } = useApp();
  const [b, setB] = useState<Billing | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const [paying, setPaying] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    try { setB(await api.billing()); setErr(null); } catch (e: any) { setErr(e?.message || 'Could not load your balance.'); }
  }, [api]);

  // Reload when the screen opens and when the user comes back from paying in the browser.
  useFocusEffect(useCallback(() => {
    load();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    return () => sub.remove();
  }, [load]));

  if (s === 'welcome') return <Redirect href="/welcome" />;


  const topup = async (cents: number) => {
    if (!api || paying) return;
    tap();
    setPaying(cents);
    try {
      const r = await api.topup(cents, Linking.createURL('/balance'));
      if (r.url) {
        await Linking.openURL(r.url);
        toast('Finish paying in the browser. Your balance updates when you come back.');
      } else {
        toast('Added ' + money(cents) + ' to your balance');
        await load();
      }
    } catch (e: any) { toast(e?.message || 'Something went wrong.'); } finally { setPaying(null); }
  };

  return (
    <Screen header={<TopBar title="Balance" />}>
      {!b ? (
        <View style={{ marginTop: 80, alignItems: 'center' }}>{err ? <Small>{err}</Small> : <Spinner />}</View>
      ) : (
        <>
          <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
            <Small>Your balance</Small>
            <T w={800} size={46} color={b.can_call ? t.text : t.warn} style={{ letterSpacing: -1, marginVertical: 4 }}>{money(b.balance_cents)}</T>
            <Small style={{ textAlign: 'center' }}>{b.can_call ? `About ${b.minutes_left} min of calls` : 'Add money to make your next call'} · {money(b.price_per_minute_cents)} a minute</Small>
          </Card>

          <H3 style={{ marginTop: 24, marginBottom: 10, marginLeft: 4 }}>Add money</H3>
          {b.payments ? (
            <>
              <Row gap={10}>
                {b.packs_cents.map((c, i) => (
                  <Pressable key={c} onPress={() => topup(c)} disabled={!!paying} style={({ pressed }) => ({ flex: 1, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
                    <Glass interactive style={{ alignItems: 'center', paddingVertical: 16, borderRadius: 22 }}>
                      {paying === c ? <Spinner /> : <T w={800} size={20}>{money(c)}</T>}
                      <Small>about {Math.floor(c / b.price_per_minute_cents)} min</Small>
                      {i === 1 ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 22, borderWidth: 2, borderColor: t.text }} /> : null}
                    </Glass>
                  </Pressable>
                ))}
              </Row>
              <Row gap={10} style={{ marginTop: 12 }}>
                <Row gap={4} style={{ flex: 1, backgroundColor: t.field, borderWidth: 1, borderColor: t.dark ? t.line : t.rim, borderRadius: 999, paddingHorizontal: 16, height: 46 }}>
                  <T w={700}>$</T>
                  <TextInput value={custom} onChangeText={(v) => setCustom(v.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder={'Other amount, from $' + ((b.min_topup_cents || 500) / 100)}
                    placeholderTextColor={t.muted} style={{ flex: 1, fontFamily: font[600], fontSize: 16, color: t.text }} />
                </Row>
                <Btn small title="Add" disabled={!custom || !!paying} onPress={() => {
                  const cents = Math.round(Number(custom.replace(',', '.')) * 100);
                  const min = b.min_topup_cents || 500, max = b.max_topup_cents || 50000;
                  if (!(cents >= min)) return toast('The smallest top-up is ' + money(min) + '.');
                  if (cents > max) return toast('The largest top-up is ' + money(max) + '.');
                  return topup(cents);
                }} style={{ alignSelf: 'center' }} />
              </Row>
              <Small style={{ marginTop: 10, marginHorizontal: 4 }}>You pay securely with Stripe. Only the time the call is connected is charged, {b.billing_step_seconds === 1 ? 'by the second' : 'per started minute'}. Calls nobody answers are free.</Small>
              {b.prices?.length ? (
                <Card style={{ marginTop: 12 }}>
                  <Small style={{ marginBottom: 6 }}>Prices from the Dialess number</Small>
                  {b.prices.map((p) => (
                    <Row key={p.prefix} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                      <T>{p.label}</T>
                      <T w={700}>{money(p.cents)} a minute</T>
                    </Row>
                  ))}
                </Card>
              ) : null}
              {b.test_mode ? (
                <Notice icon="alert" style={{ marginTop: 12 }}><T size={13.5}>Test mode: no real money is taken. Pay with card <Bold>4242 4242 4242 4242</Bold>, any future date and any CVC.</T></Notice>
              ) : null}
              {b.demo ? <Notice icon="alert" style={{ marginTop: 12 }}><T size={13.5}>Demo: top-ups are added at once, with no payment.</T></Notice> : null}
            </>
          ) : (
            <Notice icon="alert"><T size={13.5}>Top-ups are not switched on yet.</T></Notice>
          )}

          <H3 style={{ marginTop: 24, marginBottom: 10, marginLeft: 4 }}>History</H3>
          <ListGroup>
            {b.ledger.length ? b.ledger.map((l) => (
              <ListItem key={l.id} icon={KIND_ICON[l.kind] || 'euro'} title={l.note || l.kind} sub={whenText(l.at)}
                right={<T w={700} color={l.amount_cents < 0 ? t.text : t.ok}>{(l.amount_cents < 0 ? '' : '+') + money(l.amount_cents)}</T>}
                onPress={l.call_id ? () => router.push(('/call/' + l.call_id) as any) : undefined} />
            )) : <ListItem title="Nothing yet." />}
          </ListGroup>
        </>
      )}
    </Screen>
  );
}
