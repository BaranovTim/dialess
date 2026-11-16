import React, { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { DEFAULT_SERVER, useApp } from '../lib/state';
import { store } from '../lib/store';
import { Btn, Card, Field, H1, H2, Notice, Screen, Small, Sub, T, Wordmark, Orb } from '../ui/kit';

// First screen. Phone first: number → Next → SMS code → you're in. Email + password is a fallback.
export default function Welcome() {
  const { api, settings, saveSettings, setSignedIn, setProfile, bootError, toast } = useApp();
  const [step, setStep] = useState<'phone' | 'code' | 'email'>('phone');
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [emailMode, setEmailMode] = useState<'signup' | 'signin'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [server, setServer] = useState(settings.serverUrl || DEFAULT_SERVER);
  const live = api?.mode === 'live';
  const demo = api?.mode === 'demo';

  const done = (isNew: boolean) => { setProfile(null); setSignedIn(true); router.replace(isNew ? '/setup' : '/'); };
  const sendCode = async () => {
    const r = await api!.sendCode(phone);
    setSentTo(r.phone); setCode(''); setStep('code');
    store.set('dialess-login-phone', r.phone);
  };
  const verify = async () => {
    const r = await api!.verifyCode(sentTo, code);
    done(r.isNew);
  };
  const emailAuth = async () => {
    if (emailMode === 'signup') {
      try { await api!.signUp(name.trim(), email.trim(), password); }
      catch (e: any) {
        if (/already|registered|exists/i.test(e?.message || '')) { setEmailMode('signin'); throw new Error('You already have an account with this email. Sign in below.'); }
        throw e;
      }
    } else await api!.signIn(email.trim(), password);
    done(emailMode === 'signup');
  };
  const startDemo = async () => {
    if (settings.mode !== 'demo') await saveSettings({ mode: 'demo' });
    setTimeout(() => router.replace('/setup?demo=1'), 0);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={{ paddingTop: 10 }}><Wordmark /></View>
        <View style={{ alignItems: 'center', marginTop: 30, marginBottom: 24 }}><Orb size={92} /></View>
        <H1>Type what you need.{'\n'}An AI makes the call.</H1>
        {bootError && !live ? <Notice tone="warn" icon="alert" style={{ marginTop: 18 }}>{bootError}</Notice> : null}

        {!live && !demo ? null : step === 'code' ? (
          <Card style={{ marginTop: 22, gap: 12 }} pad={18}>
            <H2>Enter the code</H2>
            <Sub>We sent a 6-digit code by SMS to {sentTo}.{demo ? ' In the demo it is 123456.' : ''}</Sub>
            <Field label="Code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" placeholder="123456" autoFocus />
            <Btn title="Continue" onPress={verify} disabled={code.length < 6} />
            <Pressable onPress={async () => { try { await api!.sendCode(sentTo); toast('New code sent'); } catch (e: any) { toast(e?.message || 'Could not send a code.'); } }} style={{ alignItems: 'center' }}>
              <Small>Didn't get it? <T size={13} w={700}>Send a new code</T></Small>
            </Pressable>
            <Pressable onPress={() => setStep('phone')} style={{ alignItems: 'center' }}><Small>Change number</Small></Pressable>
          </Card>
        ) : step === 'email' ? (
          <Card style={{ marginTop: 22, gap: 12 }} pad={18}>
            <H2>{emailMode === 'signup' ? 'Create your account' : 'Sign in with email'}</H2>
            {emailMode === 'signup' ? <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" placeholder="Amara Okafor" /> : null}
            <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 6 characters" />
            <Btn title={emailMode === 'signup' ? 'Create account' : 'Sign in'} onPress={emailAuth} disabled={!email || password.length < 6 || (emailMode === 'signup' && !name.trim())} />
            <Pressable onPress={() => setEmailMode(emailMode === 'signup' ? 'signin' : 'signup')} style={{ alignItems: 'center' }}>
              <Small>{emailMode === 'signup' ? 'Already have an account? ' : 'New here? '}<T size={13} w={700}>{emailMode === 'signup' ? 'Sign in' : 'Create an account'}</T></Small>
            </Pressable>
            <Pressable onPress={() => setStep('phone')} style={{ alignItems: 'center' }}><Small>Use my phone number instead</Small></Pressable>
          </Card>
        ) : (
          <Card style={{ marginTop: 22, gap: 12 }} pad={18}>
            <H2>Get started</H2>
            <Sub>Enter your phone number. We text you a code, and you're in.</Sub>
            <Field label="Your phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="+370 612 34 567" />
            <Btn title="Send me a code" icon="msg" onPress={sendCode} disabled={phone.replace(/\D/g, '').length < 8} />
            <Pressable onPress={() => setStep('email')} style={{ alignItems: 'center' }}><Small>Use email instead</Small></Pressable>
          </Card>
        )}

        {step !== 'code' ? (
          <Small style={{ textAlign: 'center', marginTop: 14 }}>
            By continuing you agree to the{' '}
            <T size={13} w={700} onPress={() => Linking.openURL('https://www.dialess.live/terms.html')}>Terms</T> and the{' '}
            <T size={13} w={700} onPress={() => Linking.openURL('https://www.dialess.live/privacy.html')}>Privacy policy</T>.
          </Small>
        ) : null}

        {!live && settings.mode === 'live' ? (
          <Card style={{ marginTop: 22, gap: 12 }} pad={18}>
            <H2>Connect to the server</H2>
            <Field label="Dialess server address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={DEFAULT_SERVER} />
            <Btn title="Connect" icon="server" onPress={() => saveSettings({ mode: 'live', serverUrl: server.trim().replace(/\/+$/, '') })} />
          </Card>
        ) : null}

        {step !== 'code' ? (
          demo ? (
            <>
              <Btn title="Use real calls instead" kind="ghost" onPress={() => saveSettings({ mode: 'live', serverUrl: settings.serverUrl || DEFAULT_SERVER })} style={{ marginTop: 10 }} />
            </>
          ) : (
null
          )
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
