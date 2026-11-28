import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../lib/state';
import { LANGS } from '../lib/format';
import { getAvatar, setAvatar } from '../lib/avatar';
import { Btn, Field, H2, Screen, Small, Spinner, Sub, T, UserAvatar, Wordmark, tap } from '../ui/kit';
import { Glass } from '../ui/glass';
import { Icon } from '../ui/icons';
import { AvatarGrid } from '../ui/avatar';

// After a new account: name (if missing) + the language you read, personal or business use, then your picture. Your phone
// number is already confirmed by the SMS code, so there is no separate number check.
export default function Setup() {
  const p = useLocalSearchParams<{ demo?: string }>();
  const { api, signedIn, setSignedIn, profile, setProfile, loadMe, identity, toast, t } = useApp();
  const steps = identity?.required ? 4 : 3; // the ID check comes last
  const [step, setStep] = useState<'language' | 'type' | 'avatar'>('language');
  const [kind, setKind] = useState<'personal' | 'business'>('personal');
  const [bizName, setBizName] = useState('');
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
      <Screen footer={<Btn title={avatar ? 'Continue' : 'Skip for now'} kind={avatar ? 'primary' : 'secondary'} onPress={() => router.replace(kind === 'business' ? '/business' : '/')} />}>
        <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View>
        <Small>Step 3 of {steps}</Small>
        <H2 style={{ marginTop: 6 }}>Pick your picture</H2>
        <Sub style={{ marginTop: 8, marginBottom: 22 }}>It shows at the top of the app. Tap it any time to open your settings.</Sub>
        <View style={{ alignItems: 'center', marginBottom: 24 }}><UserAvatar size={96} icon={avatar} /></View>
        <AvatarGrid current={avatar} onPick={(icon) => { setAvatar(profile.id, icon); setAv(icon); setProfile({ ...profile }); }} />
      </Screen>
    );
  }

  if (step === 'type') {
    const opt = (k: 'personal' | 'business', title: string, sub: string, icon: string) => {
      const sel = kind === k;
      return (
        <Pressable key={k} onPress={() => { tap(); setKind(k); }} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
          <Glass interactive tint={sel ? t.text : undefined} style={{ padding: 16, borderRadius: 22, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <Icon name={icon} color={sel ? t.bg : t.text} />
            <View style={{ flex: 1 }}>
              <T w={700} size={16} color={sel ? t.bg : t.text}>{title}</T>
              <Small color={sel ? t.bg : t.muted}>{sub}</Small>
            </View>
          </Glass>
        </Pressable>
      );
    };
    return (
      <Screen footer={<Btn title="Continue" onPress={async () => {
        if (kind === 'business' && !bizName.trim()) return toast('Add the name of your business.');
        try {
          const r = await api!.setAccountType(kind, kind === 'business' ? bizName.trim() : undefined);
          if (r?.profile) setProfile(r.profile);
        } catch (e: any) { return toast(e.message); }
        setStep('avatar');
      }} />}>
        <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View>
        <Small>Step 2 of {steps}</Small>
        <H2 style={{ marginTop: 6 }}>How will you use Dialess?</H2>
        <Sub style={{ marginTop: 8, marginBottom: 18 }}>You can change this later in Settings.</Sub>
        <View style={{ gap: 10 }}>
          {opt('personal', 'For myself', 'The AI makes calls for you: bookings, questions, appointments.', 'user')}
          {opt('business', 'For my business', 'An AI receptionist answers your calls. You can still make calls too.', 'brief')}
        </View>
        {kind === 'business' ? (
          <View style={{ marginTop: 20 }}>
            <Field label="Business name" value={bizName} onChangeText={setBizName} placeholder="Baltic Cuts" autoCapitalize="words" />
          </View>
        ) : null}
      </Screen>
    );
  }

  // With an ID check, the name comes from the ID.
  const needName = !profile.display_name && !identity?.required;
  return (
    <Screen footer={<Btn title="Continue" onPress={async () => {
      if (needName && !name.trim()) return toast('Add your name first.');
      const pr = await api!.updateProfile(needName ? { app_language: lang, display_name: name.trim() } : { app_language: lang }); if (pr) setProfile(pr);
      setStep('type');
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
