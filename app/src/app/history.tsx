import React from 'react';
import { View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useApp } from '../lib/state';
import { useSession } from '../lib/useSession';
import { isToday, pretty, schedText, whenText } from '../lib/format';
import { isRoot, lastOf } from '../lib/chain';
import { Avatar, Btn, Card, H3, TopBar, ListGroup, ListItem, Row, Screen, Small, Spinner, StatusPill, Sub } from '../ui/kit';
import { Icon } from '../ui/icons';

export default function History() {
  const s = useSession();
  const { calls, refreshCalls, t } = useApp();
  useFocusEffect(React.useCallback(() => { refreshCalls(); }, [refreshCalls]));
  if (s === 'welcome') return <Redirect href="/welcome" />;
  if (s === 'loading') return <Screen header={<TopBar title="History" />}><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;
  const sched = calls.filter((c) => c.status === 'draft' && c.scheduled_for);
  const rest = calls.filter((c) => !sched.includes(c) && isRoot(calls, c));
  const groups: [string, typeof calls][] = [['Scheduled', sched], ['Today', rest.filter((c) => isToday(c.created_at))], ['Earlier', rest.filter((c) => !isToday(c.created_at))]];
  return (
    <Screen header={<TopBar title="History" />}>
      {calls.length ? groups.map(([label, list]) => list.length ? (
        <View key={label}>
          <H3 style={{ marginTop: 20, marginBottom: 10, marginLeft: 4 }}>{label}</H3>
          <ListGroup>
            {list.map((c) => (
              <ListItem key={c.id} title={(c.agent_notes as any)?.title || c.business_name || pretty(c.to_e164)}
                sub={(lastOf(calls, c).headline || c.goal || c.request_text || '') + '\n' + (c.scheduled_for && c.status === 'draft' ? schedText(c.scheduled_for) : whenText(lastOf(calls, c).created_at))}
                right={<StatusPill call={lastOf(calls, c)} />} onPress={() => router.push(('/call/' + c.id) as any)} />
            ))}
          </ListGroup>
        </View>
      ) : null) : (
        <Card style={{ marginTop: 22, alignItems: 'center', padding: 30 }}>
          <Sub>No calls yet.</Sub>
          <Btn small title="Make your first call" style={{ marginTop: 14, alignSelf: 'center' }} onPress={() => router.dismissTo('/')} />
        </Card>
      )}
      <Row gap={6} style={{ justifyContent: 'center', marginTop: 20 }}><Icon name="lock" size={14} color={t.muted} /><Small>Text only. Audio is never stored.</Small></Row>
    </Screen>
  );
}
