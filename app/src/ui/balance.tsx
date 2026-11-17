// Balance helpers shared by screens: euro formatting and the header pill.
import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useApp } from '../lib/state';
import type { Billing } from '../lib/api';
import { T, tap } from './kit';
import { Icon } from './icons';
import { Glass } from './glass';

export const money = (c: number) => (c < 0 ? '−' : '') + '$' + (Math.abs(c) / 100).toFixed(2);

/** A small balance pill for headers. Taps open the Balance screen. */
export function BalancePill() {
  const { api, t } = useApp();
  const [b, setB] = useState<Billing | null>(null);
  useFocusEffect(useCallback(() => { api?.billing().then(setB).catch(() => {}); }, [api]));
  if (!b || !b.enabled) return null;
  const low = !b.can_call;
  return (
    <Pressable onPress={() => { tap(); router.push('/balance'); }} hitSlop={6} style={({ pressed }) => ({ marginRight: 10, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      <Glass interactive style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 34, borderRadius: 999 }}>
        {low ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 999, backgroundColor: t.warnSoft }} /> : null}
        <T w={700} size={13.5} color={low ? t.warn : t.text}>{(b as any).unlimited ? '∞' : money(b.balance_cents)}</T>
        {low ? <Icon name="plus" size={13} color={t.warn} /> : null}
      </Glass>
    </Pressable>
  );
}
