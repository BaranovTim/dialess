import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useApp } from '../../lib/state';
import type { Bundle } from '../../lib/api';
import { phaseOf, pendingQuestion } from '../../lib/format';
import { Screen, Spinner } from '../../ui/kit';
import { DraftView } from '../../screens/call/Draft';
import { BlockedView, CallingView } from '../../screens/call/Blocked';
import { LiveView } from '../../screens/call/Live';
import { ResultView } from '../../screens/call/Result';
import { useCallAudio } from '../../lib/callAudio';

// One call: loads it and keeps it fresh while it is live, then shows the screen for its phase.
export default function CallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, toast, refreshCalls } = useApp();
  const [b, setB] = useState<Bundle | null>(null);
  const timer = useRef<any>(null);
  const alive = useRef(true);
  const lastPhase = useRef<string | null>(null);

  const load = useCallback(async () => {
    clearTimeout(timer.current);
    if (!api || !id) return;
    let next: Bundle;
    try { next = await api.load(String(id)); }
    catch (e: any) {
      if (!alive.current) return;
      if (e?.code === 'not_found') { toast('That call is not here any more.'); router.replace('/'); return; }
      timer.current = setTimeout(load, 2500);
      return;
    }
    if (!alive.current) return;
    setB(next);
    const ph = phaseOf(next.call);
    if (lastPhase.current && lastPhase.current !== ph) {
      refreshCalls();
      if (ph === 'live' && lastPhase.current === 'calling') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (ph === 'result') {
        const o = next.result?.outcome;
        Haptics.notificationAsync(o === 'done' ? Haptics.NotificationFeedbackType.Success : o === 'failed' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning).catch(() => {});
        if (pendingQuestion(next)) toast((next.call.business_name || 'The business') + ' asked you a question. Answer it and I\'ll call them back.');
      }
    }
    lastPhase.current = ph;
    if (ph === 'calling' || ph === 'live' || ph === 'writing') timer.current = setTimeout(load, ph === 'live' ? 700 : 1000);
    else if (ph === 'draft' && next.call.scheduled_for) timer.current = setTimeout(load, 3000);
  }, [api, id, toast, refreshCalls]);

  useEffect(() => { alive.current = true; load(); return () => { alive.current = false; clearTimeout(timer.current); }; }, [load]);

  const audio = useCallAudio(api, b?.call, b?.events); // ringing, then the live call audio

  if (!b) return <Screen><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;
  const ph = phaseOf(b.call);
  const props = { b, reload: load, setB, audio };
  if (ph === 'draft') return <DraftView {...props} />;
  if (ph === 'blocked') return <BlockedView {...props} />;
  if (ph === 'calling') return <CallingView {...props} />;
  if (ph === 'live' || ph === 'writing') return <LiveView {...props} />;
  return <ResultView {...props} />;
}
