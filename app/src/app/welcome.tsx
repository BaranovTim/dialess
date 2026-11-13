import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../lib/state';
import { Btn, Card, Field, H1, H2, Notice, Row, Screen, Small, Sub, T, Wordmark, Orb } from '../ui/kit';
import { Icon } from '../ui/icons';

export default function Welcome() {
  const { api, settings, saveSettings, setSignedIn, setProfile, bootError, toast, t } = useApp();
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [showLive, setShowLive] = useState(settings.mode === 'live');
  const [server, setServer] = useState(settings.serverUrl);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const live = api?.mode === 'live';

  const startDemo = async () => {
    if (settings.mode !== 'demo') await saveSettings({ mode: 'demo' });
    // The api object may have just changed; sign up on the demo backend after it boots.
    setTimeout(async () => { router.replace('/setup?demo=1'); }, 0);
  };
  const connect = async () => {
    const url = server.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(url)) return toast('Enter the full address, starting with https://');
    await saveSettings({ mode: 'live', serverUrl: url });
  };
  const auth = async () => {
    if (!api) return;
    if (mode === 'signup') await api.signUp(name.trim(), email.trim(), password);
    else await api.signIn(email.trim(), password);
    setProfile(null);
    setSignedIn(true);
    router.replace(mode === 'signup' ? '/setup' : '/');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={{ paddingTop: 10 }}><Wordmark /></View>
        <View style={{ alignItems: 'center', marginTop: 34, marginBottom: 26 }}><Orb size={104} /></View>
        <H1>Type what you need.{'\n'}An AI makes the call.</H1>
        <Sub style={{ marginTop: 12 }}>Dialess phones clinics, salons and offices in Lithuania for you, in Lithuanian, and tells you what was agreed.</Sub>
        <View style={{ marginTop: 18, gap: 10 }}>
          {['Says it is an AI, and that the call is transcribed, in its first sentence', 'Only agrees inside the limits you set', 'Shows your own number, and never records audio'].map((x) => (
            <Row key={x} gap={10} style={{ alignItems: 'flex-start' }}><Icon name="check" size={18} color={t.ok} width={2.4} /><T w={500} style={{ flex: 1 }}>{x}</T></Row>
          ))}
        </View>

        {bootError ? <Notice tone="warn" icon="alert" style={{ marginTop: 20 }}>{bootError}</Notice> : null}

        <Btn title="Start the demo" icon="play" onPress={startDemo} style={{ marginTop: 26 }} />
        <Small style={{ textAlign: 'center', marginTop: 8 }}>A scripted dentist call plays on your phone. Nothing is dialled.</Small>

        {!showLive ? (
          <Pressable onPress={() => setShowLive(true)} style={{ marginTop: 22, alignItems: 'center' }}>
            <T w={600} style={{ textDecorationLine: 'underline' }}>Sign in for real calls</T>
          </Pressable>
        ) : (
          <Card style={{ marginTop: 24, gap: 12 }} pad={18}>
            <H2>{!live ? 'Connect to your server' : mode === 'signup' ? 'Create your account' : 'Welcome back'}</H2>
            {!live ? (
              <>
                <Field label="Dialess server address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://dialess.up.railway.app" />
                <Btn title="Connect" icon="server" onPress={connect} />
              </>
            ) : (
              <>
                <Small>Server: {settings.serverUrl}</Small>
                {mode === 'signup' ? <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" placeholder="Amara Okafor" /> : null}
                <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />
                <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 6 characters" />
                <Btn title={mode === 'signup' ? 'Create account' : 'Sign in'} onPress={auth} disabled={!email || password.length < 6 || (mode === 'signup' && !name.trim())} />
                <Pressable onPress={() => setMode(mode === 'signup' ? 'signin' : 'signup')} style={{ alignItems: 'center' }}>
                  <Small>{mode === 'signup' ? 'Already have an account? ' : 'New here? '}<T size={13} w={700}>{mode === 'signup' ? 'Sign in' : 'Create an account'}</T></Small>
                </Pressable>
                <Pressable onPress={() => saveSettings({ mode: 'demo' }).then(() => setShowLive(false))} style={{ alignItems: 'center' }}><Small>Use the demo instead</Small></Pressable>
              </>
            )}
          </Card>
        )}
        <Small style={{ textAlign: 'center', marginTop: 22 }}>You watch the call live, in your language.</Small>
      </Screen>
    </KeyboardAvoidingView>
  );
}
