import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useApp, useCallerInfo } from '../../lib/state';
import { Lang } from '../../lib/api';
import { callLang, initials, pretty } from '../../lib/format';
import { Btn, Bubble, Card, Chip, H1, H3, Row, Screen, Small, Sub, T, TopBar } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { Glass } from '../../ui/glass';
import type { ViewProps } from './types';

export function BlockedView({ b }: ViewProps) {
  const { api, extra, refreshCalls, t } = useApp();
  const c = b.call;
  const alts: string[] = (extra[c.id] && extra[c.id].alternatives) || (c.agent_notes && c.agent_notes.alternatives) || [];
  return (
    <Screen header={<TopBar title="New call" />} footer={<Btn title="Ask for something else" kind="secondary" onPress={() => router.replace('/')} />}>
      <Bubble who="You" text={c.request_text} mine />
      <Card style={{ marginTop: 12 }} pad={18}>
        <Row style={{ marginBottom: 10 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.badSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="ban" color={t.bad} /></View>
          <T w={700} size={17}>I can't make this call</T>
        </Row>
        <Sub>{c.blocked_reason || 'Dialess cannot make this call.'}</Sub>
        <View style={{ height: 1, backgroundColor: t.line, marginVertical: 14 }} />
        <H3 style={{ marginBottom: 8 }}>I never</H3>
        {['Make payments or read out card numbers', 'Share personal code, passport or ID numbers', 'Answer bank security questions', 'Call emergency numbers. For 112, call yourself'].map((x) => (
          <Row key={x} gap={10} style={{ marginTop: 8 }}><Icon name="x" size={17} color={t.bad} width={2.3} /><T style={{ flex: 1 }}>{x}</T></Row>
        ))}
      </Card>
      {alts.length ? <H3 style={{ marginTop: 22, marginBottom: 10, marginLeft: 4 }}>I can do this instead</H3> : null}
      {alts.map((a) => (
        <Pressable key={a} onPress={async () => {
          const d = await api!.draft(a, c.to_e164, c.business_name);
          await refreshCalls();
          router.replace(('/call/' + d.call.id) as any);
        }}>
          <Card style={{ marginBottom: 10 }}>
            <Row><Icon name="help" color={t.text2} /><T w={700} style={{ flex: 1 }}>{a}</T><Icon name="chev" color={t.muted} /></Row>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

function Ring({ delay }: { delay: number }) {
  const { t } = useApp();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 2200, delay, easing: Easing.out(Easing.ease), useNativeDriver: true }));
    loop.start(); return () => loop.stop();
  }, [a, delay]);
  return <Animated.View style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: t.text,
    opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 2.1] }) }] }} />;
}

export function CallingView({ b, audio }: ViewProps) {
  const { api, profile, t } = useApp();
  const { ownNumber, callerText } = useCallerInfo();
  const { callerId } = useApp();
  const c = b.call;
  const name = (profile && profile.display_name) || 'you';
  const gen = (c.agent_notes && c.agent_notes.user_name_genitive_lt) || name;
  const lang = callLang(c);
  return (
    <Screen footer={<Btn title="Cancel" icon="phone-off" kind="danger" onPress={() => api!.end(c.id)} />}>
      <View style={{ alignItems: 'center', marginTop: 70 }}>
        <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
          <Ring delay={0} /><Ring delay={1100} />
          <Glass style={{ width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' }}>
            <T w={800} size={32} color={t.text2}>{initials(c.business_name || c.to_e164)}</T>
          </Glass>
        </View>
        <T w={700} size={13} color={t.muted} style={{ marginTop: 64 }}>{c.status === 'ringing' ? 'Ringing…' : 'Calling…'}</T>
        <H1 style={{ marginTop: 6, textAlign: 'center' }}>{c.business_name || pretty(c.to_e164)}</H1>
        <Sub style={{ marginTop: 6 }}>{pretty(c.to_e164)}</Sub>
        <Glass style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 }}>
          <Icon name="phone" size={14} color={t.text2} />
          <Small color={t.text2}>From {ownNumber ? 'your number ' + pretty(callerId!.phone_e164) : callerText.toLowerCase()}</Small>
        </Glass>
        {audio?.available ? (
          <View style={{ marginTop: 12 }}>
            <Chip label={audio.muted ? 'Sound off' : 'Sound on'} icon={audio.muted ? 'volume-off' : 'volume'} selected={!audio.muted} onPress={audio.toggle} />
          </View>
        ) : null}
      </View>
      <Card style={{ marginTop: 34 }}>
        <H3 style={{ marginBottom: 8 }}>My first sentence</H3>
        <T w={600}>"{Lang.disclosure('en', name)}"</T>
        {lang !== 'en' ? <Small style={{ fontStyle: 'italic', marginTop: 6 }}>{Lang.disclosure(lang, lang === 'lt' ? gen : name)}</Small> : null}
        <Row gap={6} style={{ marginTop: 10 }}><Icon name="shield" size={14} color={t.muted} /><Small>AI disclosure and GDPR notice, every call</Small></Row>
      </Card>
    </Screen>
  );
}
