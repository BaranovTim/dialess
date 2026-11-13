import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../lib/state';
import { store } from '../lib/store';
import { LANGS } from '../lib/format';
import { Btn, Card, Field, H2, Notice, Pill, Row, Screen, Small, Spinner, Sub, T, TopBar, Wordmark, shadow, tap } from '../ui/kit';
import { Icon } from '../ui/icons';

export default function Setup() {
  const p = useLocalSearchParams<{ step?: string; demo?: string; next?: string }>();
  const { api, signedIn, setSignedIn, profile, setProfile, loadMe, setCallerId, toast, t } = useApp();
  const [step, setStep] = useState<'language' | 'number'>(p.step === 'number' ? 'number' : 'language');
  const [lang, setLang] = useState('en');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState<string>(() => store.get<string>('dialess-login-phone') || '');
  const [code, setCode] = useState<string | null>(null);
  const [noCall, setNoCall] = useState(false);
  const poll = useRef<any>(null);
  const next = typeof p.next === 'string' ? p.next : '/';

  useEffect(() => {
    (async () => {
      if (!api) return;
      if (p.demo && api.mode === 'demo' && !signedIn) { await api.signUp(''); setSignedIn(true); }
      if (api.getSession() && !profile) await loadMe().catch(() => {});
    })();
  }, [api, p.demo, signedIn, profile, loadMe, setSignedIn]);
  useEffect(() => { if (profile?.app_language) setLang(profile.app_language); }, [profile?.app_language]);
  useEffect(() => () => clearInterval(poll.current), []);

  const done = () => { clearInterval(poll.current); router.replace(next as any); };

  if (!profile) return <Screen><View style={{ marginTop: 120, alignItems: 'center' }}><Spinner /></View></Screen>;

  if (step === 'language') {
    return (
      <Screen footer={<Btn title="Continue" onPress={async () => {
        const needName = !profile?.display_name;
        if (needName && !name.trim()) return toast('Add your name first.');
        const pr = await api!.updateProfile(needName ? { app_language: lang, display_name: name.trim() } : { app_language: lang }); if (pr) setProfile(pr);
        setStep('number');
      }} />}>
        <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View>
        <Small>Step 1 of 2</Small>
        {!profile.display_name ? (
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
              <Pressable key={c} onPress={() => { tap(); setLang(c); }} style={{ width: '31%', padding: 12, borderRadius: 16, backgroundColor: sel ? t.text : t.surface, ...shadow(t) }}>
                <T w={700} color={sel ? t.bg : t.text} numberOfLines={1}>{native}</T>
                <Small color={sel ? t.surface3 : t.muted} numberOfLines={1}>{en}</Small>
              </Pressable>
            );
          })}
        </View>
      </Screen>
    );
  }

  const verify = async () => {
    const v = await api!.startVerify(phone);
    if (v.verified) { setCallerId(await api!.getCallerId()); toast('Your number is verified'); return done(); }
    setCode(v.code); setNoCall(false);
    clearInterval(poll.current);
    const started = Date.now();
    poll.current = setInterval(async () => {
      if (Date.now() - started > 45000) { clearInterval(poll.current); setNoCall(true); return; }
      try {
        const st = await api!.checkVerify(v.id);
        if (st === 'verified') { setCallerId(await api!.getCallerId()); toast('Your number is verified'); done(); }
        else if (st === 'failed') { clearInterval(poll.current); setCode(null); toast('The code was not entered. Try again.'); }
      } catch { /* keep polling */ }
    }, 2000);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={p.step === 'number' ? <TopBar /> : undefined}>
        {p.step !== 'number' ? <View style={{ paddingTop: 10, marginBottom: 26 }}><Wordmark /></View> : null}
        {p.step !== 'number' ? <Small>Step 2 of 2</Small> : null}
        <H2 style={{ marginTop: 6 }}>Calls come from your own number</H2>
        <Sub style={{ marginTop: 8, marginBottom: 18 }}>So the business sees a number it can call back. We just need to check the number is yours.</Sub>
        {code ? (
          <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
            <Pill label="Calling you now" live />
            <T w={600} style={{ textAlign: 'center', marginVertical: 14 }}>Answer the call and type this code{'\n'}on your phone keypad</T>
            <Row gap={8}>{code.split('').map((d, i) => (
              <View key={i} style={{ width: 40, height: 52, borderRadius: 12, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}><T w={800} size={24}>{d}</T></View>
            ))}</Row>
            {noCall ? (
              <Notice tone="warn" icon="alert" style={{ marginTop: 14 }}>The call didn't come through. You can try again, call from a local Lithuanian number (below), or do this later. You can still sign in and use the app.</Notice>
            ) : null}
            <Pressable onPress={() => { clearInterval(poll.current); setCode(null); setNoCall(false); }} style={{ marginTop: 14 }}><Small>Didn't get a call? <T size={13} w={700}>Try again</T></Small></Pressable>
          </Card>
        ) : (
          <>
            <Field label="Your mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="+370 612 34 567" />
            <Btn title="Call me with a code" icon="phone" onPress={verify} disabled={phone.replace(/\D/g, '').length < 8} style={{ marginTop: 14 }} />
          </>
        )}
        <Notice icon="shield" style={{ marginTop: 16 }}>Your number is only used as caller ID for calls you confirm. Nothing is ever dialled without your tap on Confirm.</Notice>
        <Pressable onPress={async () => { const pr = await api!.updateProfile({ caller_id_mode: 'local' }); if (pr) setProfile(pr); toast('Calls will come from a local Lithuanian number'); done(); }}>
          <Card style={{ marginTop: 12 }}>
            <Row>
              <Icon name="sim" color={t.text2} />
              <View style={{ flex: 1 }}><T w={700}>Abroad, or no Lithuanian number?</T><Small>Call from a local Lithuanian number instead. Callbacks are forwarded to you.</Small></View>
              <Icon name="chev" color={t.muted} />
            </Row>
          </Card>
        </Pressable>
        <Pressable onPress={done} style={{ alignItems: 'center', marginTop: 18 }}><Small>I'll do this later</Small></Pressable>
      </Screen>
    </KeyboardAvoidingView>
  );
}
