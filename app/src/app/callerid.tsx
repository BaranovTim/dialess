import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../lib/state';
import { store } from '../lib/store';
import { Btn, Card, Field, H2, Notice, Pill, Row, Screen, Small, Sub, T, TopBar } from '../ui/kit';

// Optional: show your own number when the AI calls. Twilio calls you once and you type a code
// on the keypad, so it knows the number is yours. Without this, calls show the Dialess number.
export default function CallerIdScreen() {
  const { api, setCallerId, toast, t } = useApp();
  const [phone, setPhone] = useState<string>(() => store.get<string>('dialess-login-phone') || '');
  const [code, setCode] = useState<string | null>(null);
  const [noCall, setNoCall] = useState(false);
  const poll = useRef<any>(null);
  useEffect(() => () => clearInterval(poll.current), []);

  const done = async () => { clearInterval(poll.current); setCallerId(await api!.getCallerId()); toast('Your number is verified. Calls now show it.'); router.back(); };
  const start = async () => {
    const v = await api!.startVerify(phone);
    if (v.verified) return done();
    setCode(v.code); setNoCall(false);
    clearInterval(poll.current);
    const started = Date.now();
    poll.current = setInterval(async () => {
      if (Date.now() - started > 60000) { clearInterval(poll.current); setNoCall(true); return; }
      try {
        const st = await api!.checkVerify(v.id);
        if (st === 'verified') done();
        else if (st === 'failed') { clearInterval(poll.current); setNoCall(true); }
      } catch { /* keep polling */ }
    }, 2000);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<TopBar title="Show my number on calls" />}>
        <H2>Show your own number on calls</H2>
        <Sub style={{ marginTop: 8, marginBottom: 18 }}>Optional. You can already make calls; they show the Dialess number. To show your own number instead, our phone provider has to check it once with a short call where you type a code on the keypad.</Sub>
        {code ? (
          <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
            <Pill label={noCall ? "Couldn't call you" : 'Calling you now'} live={!noCall} tone={noCall ? 'warn' : 'info'} />
            <T w={600} style={{ textAlign: 'center', marginVertical: 14 }}>Answer the call and type this code{'\n'}on your phone keypad</T>
            <Row gap={8}>{code.split('').map((d, i) => (
              <View key={i} style={{ width: 40, height: 52, borderRadius: 12, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}><T w={800} size={24}>{d}</T></View>
            ))}</Row>
            {noCall ? <Notice tone="warn" icon="alert" style={{ marginTop: 16 }}>Our phone provider couldn't call this number. Calls to Lithuanian numbers are blocked on its side right now, and we're getting that fixed. Until then, your calls simply show the Dialess number. Nothing else changes.</Notice> : null}
            <Pressable onPress={() => { clearInterval(poll.current); setCode(null); setNoCall(false); }} style={{ marginTop: 14 }}><Small>Try again</Small></Pressable>
          </Card>
        ) : (
          <>
            <Field label="Your mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="+370 612 34 567" />
            <Btn title="Call me with a code" icon="phone" onPress={start} disabled={phone.replace(/\D/g, '').length < 8} style={{ marginTop: 14 }} />
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
