import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../lib/state';
import { LANGS } from '../lib/format';
import { getAvatar, setAvatar } from '../lib/avatar';
import { Btn, Field, H2, Screen, Small, Spinner, Sub, T, UserAvatar, Wordmark, tap } from '../ui/kit';
import { Glass } from '../ui/glass';
import { AvatarGrid } from '../ui/avatar';

// After a new account: name (if missing) + the language you read, then your picture. Your phone
// number is already confirmed by the SMS code, so there is no separate number check.
export default function Setup() {
  const p = useLocalSearchParams<{ demo?: string }>();
  const { api, signedIn, setSignedIn, profile, setProfile, loadMe, identity, toast, t } = useApp();
  const steps = identity?.required ? 3 : 2; // the ID check comes last
  const [step, setStep] = useState<'language' | 'avatar'>('language');
  const [lang, setLang] = useState('en');
  const [name, setName] = useState('');
  const [avatar, setAv] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!api) return;
      if (p.demo && api.mode === 'demo' && !signedIn) { await api.signUp(''); setSignedIn(true); }
      if (api.getSession() && !profile) await loadMe().catch(() => {});
    })();
  }, [api, p.demo, signedIn, profile, loadMe, setSignedIn]);
  useEffect(() => { if (profile?.app_language) setLang(profile.app_language); if (profile) setAv(getAvatar(profile.id)); }, [profile?.app_language, profile?.id]);

  if (!profile) return <Screen><View style={{ marginTop: 120, alignItems: 'center' }}><Spinner /></View></Screen>;

  if (step === 'avatar') {
    return (
      <Screen footer={<Btn title={avatar ? 'Continue' : 'Skip for now'} kind={avatar ? 'primary' : 'secondary'} onPress={() => router.replace('/')} />}>
        <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View>
        <Small>Step 2 of {steps}</Small>
        <H2 style={{ marginTop: 6 }}>Pick your picture</H2>
        <Sub style={{ marginTop: 8, marginBottom: 22 }}>It shows at the top of the app. Tap it any time to open your settings.</Sub>
        <View style={{ alignItems: 'center', marginBottom: 24 }}><UserAvatar size={96} icon={avatar} /></View>
        <AvatarGrid current={avatar} onPick={(icon) => { setAvatar(profile.id, icon); setAv(icon); setProfile({ ...profile }); }} />
      </Screen>
    );
  }

  // With an ID check, the name comes from the ID.
  const needName = !profile.display_name && !identity?.required;
  return (
    <Screen footer={<Btn title="Continue" onPress={async () => {
      if (needName && !name.trim()) return toast('Add your name first.');
      const pr = await api!.updateProfile(needName ? { app_language: lang, display_name: name.trim() } : { app_language: lang }); if (pr) setProfile(pr);
      setStep('avatar');
    }} />}>
      <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View>
      <Small>Step 1 of {steps}</Small>
      {needName ? (
        <>
          <H2 style={{ marginTop: 6 }}>What's your name?</H2>
          <Sub style={{ marginTop: 8, marginBottom: 12 }}>The AI says it calls on your behalf.</Sub>
          <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" placeholder="Amara Okafor" />
          <View style={{ height: 26 }} />
        </>
      ) : null}
      <H2 style={{ marginTop: 6 }}>Which language do you read?</H2>
      <Sub style={{ marginTop: 8, marginBottom: 18 }}>You type and read in this language. On the call, the AI speaks the business's language.</Sub>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {LANGS.map(([c, native, en]) => {
          const sel = c === lang;
          return (
            <Pressable key={c} onPress={() => { tap(); setLang(c); }} style={({ pressed }) => ({ width: '31%', transform: [{ scale: pressed ? 0.96 : 1 }] })}>
              <Glass interactive tint={sel ? t.text : undefined} style={{ padding: 12, borderRadius: 18 }}>
                <T w={700} color={sel ? t.bg : t.text} numberOfLines={1}>{native}</T>
                <Small color={t.muted} numberOfLines={1}>{en}</Small>
              </Glass>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}
