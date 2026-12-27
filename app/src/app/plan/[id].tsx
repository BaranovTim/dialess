import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../../lib/state';
import type { Bundle } from '../../lib/api';
import { Screen, Spinner } from '../../ui/kit';
import { DraftView } from '../../screens/call/Draft';

// The plan of a call that has not started, opened from the chat to change it or pick a time.
export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, toast } = useApp();
  const [b, setB] = useState<Bundle | null>(null);
  const load = useCallback(async () => {
    if (!api || !id) return;
    try {
      const next = await api.load(String(id));
      if (next.call.status !== 'draft') { router.back(); return; }
      setB(next);
    } catch (e: any) { toast(e?.message || 'Could not open it.'); router.back(); }
  }, [api, id, toast]);
  useEffect(() => { load(); }, [load]);
  if (!b) return <Screen><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;
  return <DraftView b={b} setB={setB} reload={load} editOnly />;
}
