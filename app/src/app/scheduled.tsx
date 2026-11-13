import React from 'react';
import { View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useApp } from '../lib/state';
import { useSession } from '../lib/useSession';
import { pretty, schedText } from '../lib/format';
import { Btn, Card, ListGroup, ListItem, Pill, Screen, Small, Spinner, Sub, TopBar } from '../ui/kit';

// All planned calls, and a button to plan a new one.
export default function Scheduled() {
  const s = useSession();
  const { calls, refreshCalls } = useApp();
  useFocusEffect(React.useCallback(() => { refreshCalls(); }, [refreshCalls]));
  if (s === 'welcome') return <Redirect href="/welcome" />;
  const list = calls.filter((c) => c.status === 'draft' && c.scheduled_for).sort((a, b) => (a.scheduled_for! < b.scheduled_for! ? -1 : 1));
  return (
    <Screen header={<TopBar title="Scheduled calls" />} footer={<Btn title="Schedule a call" icon="clock" onPress={() => router.replace('/?schedule=1')} />}>
      {s === 'loading' ? <View style={{ marginTop: 120, alignItems: 'center' }}><Spinner /></View> : list.length ? (
        <ListGroup>
          {list.map((c) => <ListItem key={c.id} icon="clock" title={c.business_name || pretty(c.to_e164)} sub={c.goal} right={<Pill label={schedText(c.scheduled_for!)} />} onPress={() => router.push(('/call/' + c.id) as any)} />)}
        </ListGroup>
      ) : (
        <Card style={{ alignItems: 'center', padding: 28, marginTop: 10 }}>
          <Sub style={{ textAlign: 'center' }}>No calls planned yet.</Sub>
          <Small style={{ textAlign: 'center', marginTop: 6 }}>Plan a call and I make it at that time, inside your limits. Only in business hours.</Small>
        </Card>
      )}
    </Screen>
  );
}
