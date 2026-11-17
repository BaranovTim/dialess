import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useApp, useCallerInfo } from '../../lib/state';
import { callLang, langName, mmss, nativeName, pretty } from '../../lib/format';
import { Avatar, Card, Chip, IconBtn, InputBar, Pill, Row, Small, Spinner, T, Wave, tap } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { Backdrop, Glass } from '../../ui/glass';
import { EventRow } from './Transcript';
import type { ViewProps } from './types';

function useNow(ms = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}

export function LiveView({ b, reload, audio }: ViewProps) {
  const { api, toast, t } = useApp();
  const { showOriginal } = useCallerInfo();
  const ins = useSafeAreaInsets();
  const c = b.call;
  const now = useNow();
  const scroll = useRef<any>(null);
  const [muted, setMuted] = useState(false);
  const ended = c.status === 'ended';
  const q = c.status === 'waiting_for_user' ? b.events.filter((e) => e.kind === 'question' && e.meta && e.meta.status === 'waiting').pop() : null;
  const speaking = c.speaking === 'user';
  const elapsed = c.started_at ? ((c.ended_at ? new Date(c.ended_at).getTime() : now) - new Date(c.started_at).getTime()) / 1000 : 0;
  const lastKind = b.events[b.events.length - 1];
  const aiTalking = !ended && !q && !speaking && lastKind && lastKind.kind === 'turn' && lastKind.speaker === 'business';

  useEffect(() => { if (q) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); }, [q?.id]);

  const [sentAnswer, setSentAnswer] = useState<string | null>(null);
  const answer = async (text: string) => {
    if (sentAnswer) return; // one tap = one answer
    setSentAnswer(text);
    try { await api!.answer(c.id, text); await reload(); } catch (e: any) { toast(e?.message || 'Could not send it.'); } finally { setSentAnswer(null); }
  };
  const left = q ? Math.max(0, (Number(q.meta.timeout_s) || 30) - (now - new Date(q.meta.asked_at || q.at).getTime()) / 1000) : 0;

  const goalLine = c.goal;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Backdrop />
      <View style={{ paddingTop: ins.top }}>
        <Row style={{ paddingLeft: 12, paddingRight: 18, paddingTop: 6, paddingBottom: 10 }}>
          <IconBtn name="back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          <Avatar name={c.business_name || c.to_e164} size={34} />
          <View style={{ flex: 1 }}>
            <T w={700} size={16} numberOfLines={1}>{c.business_name || pretty(c.to_e164)}</T>
            <Small>{mmss(elapsed)} · {nativeName(callLang(c))} → {langName(c.user_language)}</Small>
          </View>
          {ended ? <Pill label="Ended" /> : <Pill tone="bad" label="LIVE" live />}
        </Row>
        <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 6, padding: 11, paddingHorizontal: 14, borderRadius: 20 }}>
          <Icon name="spark" size={15} color={t.text2} />
          <T w={600} size={13} style={{ flex: 1 }} numberOfLines={2}>{goalLine}</T>
          <Icon name="lock" size={14} color={t.muted} />
        </Glass>
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 8 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} showsVerticalScrollIndicator={false}>
        {b.events.map((e) => <EventRow key={e.id + '|' + (e.text_user_lang || '') + '|' + (e.meta?.status || '')} e={e} c={c} showOriginal={showOriginal} />)}
        {aiTalking ? <Row gap={8} style={{ marginTop: 6, marginLeft: 2 }}><Wave bars={4} height={14} color={t.muted} /><Small>Dialess is answering…</Small></Row> : null}
      </ScrollView>

      <View style={{ paddingHorizontal: 14, paddingTop: 8, paddingBottom: Math.max(ins.bottom, 12) }}>
        {ended ? (
          <Row style={{ justifyContent: 'center', paddingVertical: 14 }}><Spinner /><T w={600}>The call has ended. Writing the result…</T></Row>
        ) : speaking ? (
          <View style={{ alignItems: 'center', gap: 12, paddingVertical: 6 }}>
            <Wave bars={13} height={30} />
            <T w={700}>{api?.simulate ? 'You\'re speaking (simulated, no audio)' : 'You\'re speaking'}</T>
            <Row gap={10}>
              <Chip label={muted ? 'Unmute' : 'Mute'} icon="mic" onPress={() => setMuted(!muted)} />
              <Chip label="Hand back to the AI" icon="spark" selected onPress={() => api!.handback(c.id).then(reload)} />
            </Row>
          </View>
        ) : q && sentAnswer ? (
          <Row style={{ justifyContent: 'center', paddingVertical: 14 }}><Spinner /><T w={600} style={{ flexShrink: 1 }}>Passing on your answer: “{sentAnswer}”</T></Row>
        ) : q ? (
          <Card ring={t.warn} ringWidth={1.5}>
            <Row>
              <Pill tone="warn" label="I need your answer" icon="help" />
              <View style={{ flex: 1 }} />
              <Icon name="clock" size={14} color={t.muted} /><Small>{mmss(left)} left</Small>
            </Row>
            <T w={700} size={18} style={{ marginTop: 10 }}>{q.text_user_lang}</T>
            {showOriginal && q.text_original ? <Small style={{ fontStyle: 'italic', marginTop: 2 }}>{q.text_original}</Small> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 }}>
              {(q.meta.options || []).map((o: string) => <Chip key={o} label={o} soft onPress={() => answer(o)} />)}
            </View>
            <InputBar placeholder="Or type or say your answer…" onSend={answer} />
            <Pressable onPress={() => answer('Not now, call them back later')} style={{ marginTop: 10, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Icon name="bell" size={14} color={t.muted} />
              <Small style={{ flex: 1 }}>Busy? Tap here, or don't answer: I tell them I'll call back, and you answer later.</Small>
            </Pressable>
          </Card>
        ) : (
          <InputBar glass placeholder="Type or say a hint for the AI…" onSend={(text) => api!.hint(c.id, text).then(reload)} />
        )}
        {!ended ? (
          <Row style={{ justifyContent: 'space-around', marginTop: 14 }}>
            {audio?.available && !speaking
              ? <Ctl icon={audio.muted ? 'volume-off' : 'volume'} label={audio.muted ? 'Sound off' : 'Sound on'} on={!audio.muted} onPress={audio.toggle} />
              : <Ctl icon="volume" label={speaking ? 'You' : 'Listening'} on />}
            {!speaking ? <Ctl icon="mic" label="Take over" onPress={async () => {
              const r = await api!.takeover(c.id);
              if (r.token) { toast('Taking over by voice works on the website for now. The AI keeps talking.'); await api!.handback(c.id); }
              reload();
            }} /> : <Ctl icon="spark" label="Hand back" onPress={() => api!.handback(c.id).then(reload)} />}
            <Ctl icon="phone-off" label="End" danger onPress={() => api!.end(c.id).then(reload)} />
          </Row>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

function Ctl({ icon, label, onPress, danger, on }: { icon: string; label: string; onPress?: () => any; danger?: boolean; on?: boolean }) {
  const { t, toast } = useApp();
  return (
    <Pressable disabled={!onPress} onPress={async () => { tap(); try { await onPress?.(); } catch (e: any) { toast(e?.message || 'Something went wrong.'); } }}
      style={({ pressed }) => ({ alignItems: 'center', gap: 6, width: 86, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      <Glass interactive={!!onPress} tint={danger ? t.end : on ? t.text : undefined} style={{ width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' }}>
        {icon === 'volume' ? <Wave bars={4} height={18} color={t.bg} /> : <Icon name={icon} color={danger ? '#fff' : on ? t.bg : t.text} />}
      </Glass>
      <T w={600} size={12} color={t.text2}>{label}</T>
    </Pressable>
  );
}
