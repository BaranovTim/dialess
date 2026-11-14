// Balance helpers shared by screens: euro formatting and the header pill.
import React, { useCallback, useState } from 'react';
import { Pressable } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useApp } from '../lib/state';
import type { Billing } from '../lib/api';
import { T, tap } from './kit';
import { Icon } from './icons';

export const money = (c: number) => (c < 0 ? '−' : '') + '$' + (Math.abs(c) / 100).toFixed(2);

/** A small balance pill for headers. Taps open the Balance screen. */
export function BalancePill() {
  const { api, t } = useApp();
  const [b, setB] = useState<Billing | null>(null);
  useFocusEffect(useCallback(() => { api?.billing().then(setB).catch(() => {}); }, [api]));
  if (!b || !b.enabled) return null;
  const low = !b.can_call;
  return (
    <Pressable onPress={() => { tap(); router.push('/balance'); }} hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 11, height: 32, borderRadius: 999, marginRight: 10,
        backgroundColor: low ? t.warnSoft : 'transparent', borderWidth: low ? 0 : 1, borderColor: t.line }}>
      <T w={700} size={13.5} color={low ? t.warn : t.text}>{money(b.balance_cents)}</T>
      {low ? <Icon name="plus" size={13} color={t.warn} /> : null}
    </Pressable>
  );
}
