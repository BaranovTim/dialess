// ID check for new accounts (Stripe Identity): a photo of a passport, ID card or driving licence plus a
// selfie, on Stripe's page in the browser. The AI then uses the name on the ID, which can't be changed.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import { useApp } from '../lib/state';
import { useSession } from '../lib/useSession';
import { Btn, H2, Notice, Pill, Screen, Small, Spinner, Sub, T, Wordmark } from '../ui/kit';

export default function IdCheck() {
  const s = useSession();
  const { api, identity, setIdentity, setProfile, setSignedIn, toast, t } = useApp();
  const [busy, setBusy] = useState(false);
  const status = useRef(identity?.status);
  status.current = identity?.status;

  const sync = useCallback(async () => {
    if (!api) return;
    try {
      const idc = await api.syncIdentity();
      setIdentity(idc);
      if (idc.verified) { const p = await api.getProfile(); if (p) setProfile(p); }
    } catch { /* keep what we have */ }
  }, [api, setIdentity, setProfile]);

  // Check again when the screen opens and when the user comes back from Stripe's page.
  useFocusEffect(useCallback(() => {
    sync();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') sync(); });
    return () => sub.remove();
  }, [sync]));
  // While Stripe is checking, look every few seconds.
  useEffect(() => {
    if (identity?.status !== 'processing') return;
    const iv = setInterval(sync, 5000);
    return () => clearInterval(iv);
  }, [identity?.status, sync]);

  if (s === 'welcome') return <Redirect href="/welcome" />;
  if (s === 'loading' || !identity) return <Screen><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;

  const start = async () => {
    if (!api || busy) return;
    setBusy(true);
    try {
      const r = await api.startIdentity(Linking.createURL('/id'));
      if (r.url) await Linking.openURL(r.url);
    } catch (e: any) {
      if (e?.code === 'already_verified') await sync();
      else if (e?.code === 'id_processing') setIdentity({ ...identity, status: 'processing' });
      else toast(e?.message || 'Something went wrong.');
    } finally { setBusy(false); }
  };

  if (identity.verified) {
    return (
      <Screen footer={<Btn title="Continue" onPress={() => router.replace('/')} />}>
        <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View>
        <H2 style={{ marginTop: 6 }}>You're verified</H2>
        <Sub style={{ marginTop: 8 }}>The AI introduces you on calls as <T w={700}>{identity.name}</T>, the name on your ID.</Sub>
      </Screen>
    );
  }

  if (identity.status === 'processing') {
    return (
      <Screen>
        <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View>
        <H2 style={{ marginTop: 6 }}>Checking your ID</H2>
        <Sub style={{ marginTop: 8, marginBottom: 22 }}>This usually takes a minute or two. You can leave the app open.</Sub>
        <View style={{ alignItems: 'center' }}><Pill tone="info" label="Checking" live /></View>
      </Screen>
    );
  }

  const label = identity.error ? 'Try again' : identity.status === 'requires_input' ? 'Continue verifying' : 'Verify my ID';
  return (
    <Screen footer={
      <View style={{ gap: 10 }}>
        <Btn title={label} icon="shield" busy={busy} onPress={start} />
        {identity.required
          ? <Btn kind="ghost" title="Sign out" onPress={async () => { await api!.signOut(); setProfile(null); setIdentity(null); setSignedIn(false); router.replace('/welcome'); }} />
          : <Btn kind="ghost" title="Not now" onPress={() => router.back()} />}
      </View>
    }>
      <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View>
      <Small>{identity.required ? 'Last step' : 'Optional'}</Small>
      <H2 style={{ marginTop: 6 }}>Verify your ID</H2>
      <Sub style={{ marginTop: 8, marginBottom: 18 }}>
        Dialess only makes calls for real people. Take a photo of your passport, ID card or driving licence, and a quick selfie. It takes about a minute.
      </Sub>
      {identity.error ? <Notice tone="bad" icon="alert" style={{ marginBottom: 14 }}>{identity.error}</Notice> : null}
      <Notice icon="lock">
        The AI will use the first and last name on your ID, and you can't change it later. Your ID photos are checked and kept by Stripe, our verification partner. Dialess only keeps your name. Deleting your account deletes them too.
      </Notice>
      <Small color={t.muted} style={{ marginTop: 14 }}>Stripe's page opens in the browser and brings you back here when you're done.</Small>
    </Screen>
  );
}
