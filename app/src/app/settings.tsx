import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useApp, useCallerInfo } from '../lib/state';
import { useSession } from '../lib/useSession';
import { Lang } from '../lib/api';
import { LANGS, langName, nativeName, pretty } from '../lib/format';
import { Avatar, Btn, Card, H1, H3, InputBar, ListGroup, ListItem, Pill, Row, Screen, Seg, Sheet, Small, Spinner, Switch, T } from '../ui/kit';
import { Icon } from '../ui/icons';
import { font } from '../ui/theme';

export default function Settings() {
  const s = useSession();
  const { api, profile, setProfile, setCallerId, callerId, settings, saveSettings, setSignedIn, toast, refreshCalls, t } = useApp();
  const { localMode, presets } = useCallerInfo();
  const [name, setName] = useState(profile?.display_name || '');
  const [fee, setFee] = useState(String(Number(profile?.default_max_fee_eur) || 0));
  const [server, setServer] = useState(settings.serverUrl);
  const [sheet, setSheet] = useState<null | 'read' | 'speak'>(null);
  useEffect(() => { setName(profile?.display_name || ''); }, [profile?.display_name]);

  if (s === 'welcome') return <Redirect href="/welcome" />;
  if (s === 'loading' || !profile) return <Screen tabs><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;

  const up = async (patch: any, msg?: string) => { const p = await api!.updateProfile(patch); if (p) setProfile(p); if (msg) toast(msg); };
  const inputStyle = { fontFamily: font[600], fontSize: 16, color: t.text, flex: 1 } as const;
  const head = (x: string) => <H3 style={{ marginTop: 24, marginBottom: 10, marginLeft: 4 }}>{x}</H3>;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen tabs>
        <H1 style={{ marginTop: 8 }}>Settings</H1>
        <Card style={{ marginTop: 18 }}>
          <Row>
            <Avatar name={name || 'You'} round />
            <TextInput value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={t.muted} style={inputStyle} returnKeyType="done"
              onSubmitEditing={() => name.trim() && up({ display_name: name.trim() }, 'Name saved')} />
            {name.trim() !== (profile.display_name || '') ? <Btn small kind="secondary" title="Save" onPress={() => up({ display_name: name.trim() }, 'Name saved')} /> : null}
          </Row>
        </Card>

        {head('Calls come from')}
        <Seg value={localMode ? 'local' : 'own'} options={[['own', 'My own number', 'phone'], ['local', 'Local LT number', 'sim']]} onChange={(m) => up({ caller_id_mode: m })} />
        <Card style={{ marginTop: 12 }}>
          {localMode ? (
            <Row style={{ alignItems: 'flex-start' }}>
              <Icon name="globe" color={t.text2} />
              <View style={{ flex: 1 }}><T w={700}>A Dialess number in Lithuania (+370)</T><Small>For when you're abroad or your SIM isn't Lithuanian. If they call it back, it is forwarded to you.</Small></View>
            </Row>
          ) : (
            <Row>
              <Icon name="phone" color={t.text2} />
              <View style={{ flex: 1 }}><T w={700}>{callerId ? pretty(callerId.phone_e164) : 'No number yet'}</T><Small>Businesses see this number when the AI calls.</Small></View>
              {callerId ? <Pill tone="ok" label="Verified" icon="check" /> : <Btn small kind="secondary" title="Verify" onPress={() => router.push('/setup?step=number&next=/settings')} />}
            </Row>
          )}
        </Card>

        {head('Ready answers · used without asking you')}
        <ListGroup>
          {presets.map((a, i) => (
            <ListItem key={i} icon="msg" title={a} right={<Icon name="x" size={16} color={t.muted} />} onPress={() => { const l = presets.slice(); l.splice(i, 1); up({ fallback_answers: l }); }} />
          ))}
          <View style={{ padding: 10 }}><InputBar placeholder="e.g. Any weekday after 15:00" icon="plus" onSend={(a) => up({ fallback_answers: presets.concat([a]).slice(0, 10) }, 'Ready answer added')} /></View>
        </ListGroup>
        <Small style={{ marginTop: 8, marginHorizontal: 4 }}>If they ask something these don't cover and you don't answer in time, I say "I'll check and call you back".</Small>

        {head('Appearance')}
        <Seg value={settings.theme} options={[['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'System']]} onChange={(v) => { saveSettings({ theme: v }); api?.updateProfile({ theme: v }).catch(() => {}); }} />

        {head('Language')}
        <ListGroup>
          <ListItem icon="globe" title="You read in" right={<Row gap={4}><T w={600} color={t.text2}>{nativeName(profile.app_language || 'en')}</T><Icon name="chev" size={16} color={t.muted} /></Row>} onPress={() => setSheet('read')} />
          <ListItem icon="phone" title="AI speaks on calls" sub="You can change it on each call card"
            right={<Row gap={4}><T w={600} color={t.text2}>{!profile.call_language || profile.call_language === 'auto' ? 'Auto' : nativeName(profile.call_language)}</T><Icon name="chev" size={16} color={t.muted} /></Row>} onPress={() => setSheet('speak')} />
          <ListItem icon="msg" title="Show original words" sub="The Lithuanian line under each translation" right={<Switch on={profile.show_original !== false} />} onPress={() => up({ show_original: profile.show_original === false })} />
        </ListGroup>

        {head('Default limits')}
        <ListGroup>
          <Row style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
            <Icon name="euro" color={t.text2} />
            <T w={600} style={{ flex: 1 }}>Max extra cost  €</T>
            <TextInput value={fee} onChangeText={(v) => setFee(v.replace(/\D/g, ''))} keyboardType="number-pad" style={{ ...inputStyle, flex: 0, minWidth: 50, textAlign: 'right' }} />
            <Btn small kind="secondary" title="Save" onPress={() => up({ default_max_fee_eur: Math.max(0, Number(fee) || 0) }, 'Default limit saved')} />
          </Row>
        </ListGroup>

        {head('Privacy and safety')}
        <ListGroup>
          <ListItem icon="shield" title="AI says it's an AI first" sub="Always on." right={<Icon name="lock" size={16} color={t.muted} />} />
          <ListItem icon="msg" title="Tells the business the call is transcribed" sub="Always on. Required by GDPR." right={<Icon name="lock" size={16} color={t.muted} />} />
          <ListItem icon="lock" title="Keep call audio" sub="Never. Only text is kept." right={<Icon name="lock" size={16} color={t.muted} />} />
          <ListItem icon="trash" title="Delete all call history" danger onPress={() => Alert.alert('Delete all call history?', 'This removes every call, transcript and result. It cannot be undone.', [
            { text: 'Keep it', style: 'cancel' },
            { text: 'Delete everything', style: 'destructive', onPress: () => api!.deleteHistory().then(() => { refreshCalls(); toast('Call history deleted'); }).catch((e) => toast(e.message)) },
          ])} />
        </ListGroup>

        {head('Connection')}
        <ListGroup>
          <View style={{ padding: 16, gap: 10 }}>
            <Seg value={settings.mode} options={[['demo', 'Demo', 'play'], ['live', 'Real calls', 'server']]} onChange={(m) => {
              if (m === 'live' && !settings.serverUrl) return toast('Add your server address below first.');
              saveSettings({ mode: m }).then(() => router.replace('/welcome'));
            }} />
            <Small>{settings.mode === 'demo' ? 'Demo: scripted calls play on this phone. Nothing is dialled.' : 'Real calls through ' + settings.serverUrl + (api?.simulate ? ' (the server is in simulation mode)' : '')}</Small>
            <Row gap={8} style={{ backgroundColor: t.surface2, borderRadius: 14, paddingHorizontal: 12, height: 44 }}>
              <Icon name="server" size={16} color={t.muted} />
              <TextInput value={server} onChangeText={setServer} placeholder="https://your-dialess-server" placeholderTextColor={t.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={{ ...inputStyle, fontSize: 14 }} />
              {server.trim().replace(/\/+$/, '') !== settings.serverUrl ? <Btn small title="Use" onPress={async () => {
                const url = server.trim().replace(/\/+$/, '');
                if (!/^https?:\/\//.test(url)) return toast('Enter the full address, starting with https://');
                await saveSettings({ serverUrl: url, mode: 'live' });
                router.replace('/welcome');
              }} /> : null}
            </Row>
          </View>
          {settings.mode === 'demo' ? (
            <View style={{ padding: 16, gap: 8 }}>
              <T w={600}>How long the AI waits for your answer</T>
              <Seg value={String(settings.askTimeout)} options={[['8', '8 s'], ['15', '15 s'], ['30', '30 s']]} onChange={(v) => saveSettings({ askTimeout: Number(v) }).then(() => { setSignedIn(false); router.replace('/welcome'); })} />
              <Small>Shorter is handy for recording the demo video. Changing it restarts the demo.</Small>
            </View>
          ) : null}
        </ListGroup>

        <Btn title="Sign out" icon="out" kind="secondary" style={{ marginTop: 26 }} onPress={async () => {
          await api!.signOut(); setProfile(null); setCallerId(null); setSignedIn(false); router.replace('/welcome');
        }} />
        <Small style={{ textAlign: 'center', marginTop: 14 }}>Dialess · {api?.mode === 'demo' ? 'demo mode' : 'live'}</Small>

        <Sheet visible={sheet === 'read'} onClose={() => setSheet(null)} title="You read in">
          <ListGroup>
            {LANGS.map(([code, native, en]) => <ListItem key={code} title={native} sub={en} right={code === (profile.app_language || 'en') ? <Icon name="check" color={t.ok} width={2.4} /> : null}
              onPress={() => up({ app_language: code }, 'Language saved').then(() => setSheet(null))} />)}
          </ListGroup>
        </Sheet>
        <Sheet visible={sheet === 'speak'} onClose={() => setSheet(null)} title="AI speaks on calls">
          <ListGroup>
            <ListItem title="Match the number's country" sub="Lithuanian for +370 numbers" right={!profile.call_language || profile.call_language === 'auto' ? <Icon name="check" color={t.ok} width={2.4} /> : null}
              onPress={() => up({ call_language: 'auto' }, 'Default call language saved').then(() => setSheet(null))} />
            {Lang.CALL_LANGS.map((code) => <ListItem key={code} title={nativeName(code)} sub={langName(code)} right={code === profile.call_language ? <Icon name="check" color={t.ok} width={2.4} /> : null}
              onPress={() => up({ call_language: code }, 'Default call language saved').then(() => setSheet(null))} />)}
          </ListGroup>
        </Sheet>
      </Screen>
    </KeyboardAvoidingView>
  );
}
