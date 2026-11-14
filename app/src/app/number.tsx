import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../lib/state';
import { store } from '../lib/store';
import { Btn, Field, H2, Screen, Small, Sub, T, TopBar } from '../ui/kit';

// Add a phone number to an account made with email: we text a 6-digit code, you type it in.
// (Accounts made with a phone number are already confirmed by the sign-in code.)
export default function NumberScreen() {
  const { api, toast } = useApp();
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const demo = api?.mode === 'demo';

  const send = async () => { const r = await api!.addPhone(phone); setSentTo(r.phone); setCode(''); };
  const confirm = async () => {
    const r = await api!.confirmPhone(sentTo!, code);
    store.set('dialess-login-phone', r.phone);
    toast('Your phone number is confirmed');
    router.back();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<TopBar title="Your phone number" />}>
        {sentTo ? (
          <>
            <H2>Enter the code</H2>
            <Sub style={{ marginTop: 8, marginBottom: 18 }}>We sent a 6-digit code by SMS to {sentTo}.{demo ? ' In the demo it is 123456.' : ''}</Sub>
            <Field label="Code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" placeholder="123456" autoFocus />
            <Btn title="Confirm" onPress={confirm} disabled={code.length < 6} style={{ marginTop: 14 }} />
            <Pressable onPress={async () => { try { await api!.addPhone(sentTo); toast('New code sent'); } catch (e: any) { toast(e?.message || 'Could not send a code.'); } }} style={{ alignItems: 'center', marginTop: 14 }}>
              <Small>Didn't get it? <T size={13} w={700}>Send a new code</T></Small>
            </Pressable>
            <Pressable onPress={() => setSentTo(null)} style={{ alignItems: 'center', marginTop: 8 }}><Small>Change number</Small></Pressable>
          </>
        ) : (
          <>
            <H2>Add your phone number</H2>
            <Sub style={{ marginTop: 8, marginBottom: 18 }}>We text you a code to confirm it's yours. No call needed.</Sub>
            <Field label="Your mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="+370 612 34 567" />
            <Btn title="Send me a code" icon="msg" onPress={send} disabled={phone.replace(/\D/g, '').length < 8} style={{ marginTop: 14 }} />
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
