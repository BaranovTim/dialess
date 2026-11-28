import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, TextInput, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useApp, useCallerInfo } from '../lib/state';
import { useSession } from '../lib/useSession';
import { Lang } from '../lib/api';
import { LANGS, langName, nativeName, pretty } from '../lib/format';
import { getAvatar, setAvatar } from '../lib/avatar';
import { AvatarGrid } from '../ui/avatar';
import { Btn, Card, H3, ListGroup, ListItem, Row, Screen, Seg, Sheet, Small, Pill, Spinner, Switch, T, TopBar, UserAvatar } from '../ui/kit';
import { Icon } from '../ui/icons';
import { font } from '../ui/theme';

export default function Settings() {
  const s = useSession();
  const { api, profile, setProfile, setCallerId, callerId, settings, saveSettings, setSignedIn, toast, refreshCalls, identity, t } = useApp();
  const { ownNumber } = useCallerInfo();
  const [acct, setAcct] = useState<{ phone: string | null; confirmed: boolean } | null>(null);
  useFocusEffect(React.useCallback(() => { api?.accountPhone().then(setAcct).catch(() => {}); }, [api]));
  const [name, setName] = useState(profile?.display_name || '');
  const [fee, setFee] = useState(String(Number(profile?.default_max_fee_eur) || 0));
  const [sheet, setSheet] = useState<null | 'read' | 'speak' | 'privacy' | 'avatar'>(null);
  useEffect(() => { setName(profile?.display_name || ''); }, [profile?.display_name]);

  if (s === 'welcome') return <Redirect href="/welcome" />;
  if (s === 'loading' || !profile) return <Screen header={<TopBar title="Settings" />}><View style={{ marginTop: 160, alignItems: 'center' }}><Spinner /></View></Screen>;

  const up = async (patch: any, msg?: string) => { const p = await api!.updateProfile(patch); if (p) setProfile(p); if (msg) toast(msg); };
  const inputStyle = { fontFamily: font[600], fontSize: 16, color: t.text, flex: 1 } as const;
  const head = (x: string) => <H3 style={{ marginTop: 24, marginBottom: 10, marginLeft: 4 }}>{x}</H3>;
  const chev = <Icon name="chev" size={16} color={t.muted} />;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<TopBar title="Settings" />}>
        <Card>
          <Row>
            <Pressable onPress={() => setSheet('avatar')}><UserAvatar size={52} /></Pressable>
            {profile.name_verified ? (
              <View style={{ flex: 1 }}>
                <T w={700} size={16}>{profile.display_name}</T>
                <Row gap={4} style={{ marginTop: 2 }}><Icon name="lock" size={13} color={t.muted} /><Small>Verified from your ID. The AI uses this name on calls.</Small></Row>
              </View>
            ) : (
              <>
                <TextInput value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={t.muted} style={inputStyle} returnKeyType="done"
                  onSubmitEditing={() => name.trim() && up({ display_name: name.trim() }, 'Name saved')} />
                {name.trim() !== (profile.display_name || '') ? <Btn small kind="secondary" title="Save" onPress={() => up({ display_name: name.trim() }, 'Name saved')} /> : null}
              </>
            )}
          </Row>
          <Pressable onPress={() => setSheet('avatar')} style={{ marginTop: 10 }}><Small>Tap the picture to change it</Small></Pressable>
        </Card>

        {identity?.enabled && !profile.name_verified ? (
          <ListGroup style={{ marginTop: 12 }}>
            <ListItem icon="shield" title="Verify your ID" sub={identity.required ? 'Needed before your first call' : 'Optional. Your calls then use the name on your ID'} right={chev} onPress={() => router.push('/id')} />
          </ListGroup>
        ) : null}

        {head('Phone number')}
        <ListGroup>
          {acct?.confirmed && acct.phone ? (
            <ListItem icon="phone" title={pretty(acct.phone)} sub="Confirmed by SMS." right={<Pill tone="ok" label="Verified" icon="check" />} />
          ) : (
            <ListItem icon="phone" title="Add your phone number" sub="We text you a code to confirm it. No call needed."
              right={<Row gap={4}><T w={700} size={13}>Add</T><Icon name="chev" size={16} color={t.muted} /></Row>}
              onPress={() => router.push('/number')} />
          )}
          <ListItem icon="users" title="Calls show" sub={ownNumber ? 'Your number ' + pretty(callerId!.phone_e164) + '. You can switch on each call card.' : 'The Dialess number. Optional: show your own number instead.'}
            right={ownNumber ? <Pill tone="ok" label="Your number" icon="check" /> : <Row gap={4}><T w={700} size={13}>Set up</T><Icon name="chev" size={16} color={t.muted} /></Row>}
            onPress={ownNumber ? undefined : () => router.push('/callerid')} />
        </ListGroup>

        {head('Account')}
        <ListGroup>
          {profile.account_type === 'business' ? (
            <>
              <ListItem icon="brief" title={profile.business_name || 'Business account'} sub="AI receptionist, inbox and call log" right={chev} onPress={() => router.push('/business' as any)} />
              <ListItem icon="user" title="Switch to a personal account" sub="Your receptionist stops answering calls" onPress={() => Alert.alert('Switch to a personal account?', 'Your receptionist stops answering calls. Your settings and call log are kept, so you can switch back.', [
                { text: 'Keep business', style: 'cancel' },
                { text: 'Switch', onPress: () => api!.setAccountType('personal').then((r) => { if (r?.profile) setProfile(r.profile); toast('Personal account'); }).catch((e) => toast(e.message)) },
              ])} />
            </>
          ) : (
            <ListItem icon="brief" title="Use Dialess for your business" sub="An AI receptionist answers your calls" right={chev} onPress={() => router.push('/business' as any)} />
          )}
        </ListGroup>

        {head('Appearance')}
        <Seg value={settings.theme} options={[['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'System']]} onChange={(v) => { saveSettings({ theme: v }); api?.updateProfile({ theme: v }).catch(() => {}); }} />

        {head('Language')}
        <ListGroup>
          <ListItem icon="globe" title="You read in" right={<Row gap={4}><T w={600} color={t.text2}>{nativeName(profile.app_language || 'en')}</T>{chev}</Row>} onPress={() => setSheet('read')} />
          <ListItem icon="phone" title="The AI speaks on calls" sub="New calls use your last call's language. You can change it on each call."
            right={<Row gap={4}><T w={600} color={t.text2}>{!profile.call_language || profile.call_language === 'auto' ? 'Auto' : nativeName(profile.call_language)}</T>{chev}</Row>} onPress={() => setSheet('speak')} />
          <ListItem icon="msg" title="Show original words" sub="The business's own words, in their language, under each translation" right={<Switch on={profile.show_original !== false} />} onPress={() => up({ show_original: profile.show_original === false })} />
        </ListGroup>

        {head('Extra fees')}
        <ListGroup>
          <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 6 }}>
            <Row>
              <T w={600} style={{ flex: 1 }}>Most I'll accept on top of the price</T>
              <T w={600}>$</T>
              <TextInput value={fee} onChangeText={(v) => setFee(v.replace(/\D/g, ''))} keyboardType="number-pad" style={{ ...inputStyle, flex: 0, minWidth: 44, textAlign: 'right' }} />
              <Btn small kind="secondary" title="Save" onPress={() => up({ default_max_fee_eur: Math.max(0, Number(fee) || 0) }, 'Saved')} />
            </Row>
            <Small>For example a booking or late-change fee. The AI never agrees to more. 0 means no extra fees.</Small>
          </View>
        </ListGroup>

        {head('Privacy and safety')}
        <ListGroup>
          <ListItem icon="shield" title="Privacy and safety" sub="What the AI says, what is kept, your history" right={chev} onPress={() => setSheet('privacy')} />
        </ListGroup>

        <Btn title="Sign out" icon="out" kind="secondary" style={{ marginTop: 26 }} onPress={async () => {
          await api!.signOut(); setProfile(null); setCallerId(null); setSignedIn(false); router.replace('/welcome');
        }} />

        <Sheet visible={sheet === 'avatar'} onClose={() => setSheet(null)} title="Your picture">
          <AvatarGrid onPick={(icon) => { setAvatar(profile.id, icon); setProfile({ ...profile }); setSheet(null); }} current={getAvatar(profile.id)} />
        </Sheet>
        <Sheet visible={sheet === 'privacy'} onClose={() => setSheet(null)} title="Privacy and safety">
          <ListGroup>
            <ListItem icon="shield" title="The AI says it's an AI first" sub="Always on." right={<Icon name="lock" size={16} color={t.muted} />} />
            <ListItem icon="msg" title="It tells the business the call is transcribed" sub="Always on. Required by GDPR, since you get a written transcript." right={<Icon name="lock" size={16} color={t.muted} />} />
            <ListItem icon="lock" title="Call audio" sub="Never recorded. Only the text is kept." right={<Icon name="lock" size={16} color={t.muted} />} />
            <ListItem icon="ban" title="Never shared" sub="Card numbers, ID numbers and bank answers. The AI never pays." right={<Icon name="lock" size={16} color={t.muted} />} />
            <ListItem icon="trash" title="Delete all call history" danger onPress={() => Alert.alert('Delete all call history?', 'This removes every call, transcript and result. It cannot be undone.', [
              { text: 'Keep it', style: 'cancel' },
              { text: 'Delete everything', style: 'destructive', onPress: () => api!.deleteHistory().then(() => { refreshCalls(); toast('Call history deleted'); setSheet(null); }).catch((e) => toast(e.message)) },
            ])} />
          </ListGroup>
          <ListGroup style={{ marginTop: 16 }}>
            <ListItem icon="shield" title="Privacy policy" right={chev} onPress={() => Linking.openURL('https://www.dialess.live/privacy.html')} />
            <ListItem icon="msg" title="Terms of service" right={chev} onPress={() => Linking.openURL('https://www.dialess.live/terms.html')} />
            <ListItem icon="msg" title="Contact us" sub="hello@dialess.live" right={chev} onPress={() => Linking.openURL('mailto:hello@dialess.live')} />
            <ListItem icon="trash" title="Delete my account" sub="Removes your calls, balance and sign-in for good" danger onPress={() => Alert.alert('Delete your account?', 'This removes your calls, transcripts, phone numbers, balance and sign-in for good. Unused paid balance is not refunded automatically: email hello@dialess.live first if you want it back.', [
              { text: 'Keep it', style: 'cancel' },
              { text: 'Delete my account', style: 'destructive', onPress: () => api!.deleteAccount().then(() => { setSheet(null); setProfile(null); setCallerId(null); setSignedIn(false); router.replace('/welcome'); }).catch((e) => toast(e.message)) },
            ])} />
          </ListGroup>
        </Sheet>
        <Sheet visible={sheet === 'read'} onClose={() => setSheet(null)} title="You read in">
          <ListGroup>
            {LANGS.map(([code, native, en]) => <ListItem key={code} title={native} sub={en} right={code === (profile.app_language || 'en') ? <Icon name="check" color={t.ok} width={2.4} /> : null}
              onPress={() => up({ app_language: code }, 'Language saved').then(() => setSheet(null))} />)}
          </ListGroup>
        </Sheet>
        <Sheet visible={sheet === 'speak'} onClose={() => setSheet(null)} title="The AI speaks on calls">
          <ListGroup>
            <ListItem title="Automatic" sub="Your last call's language, or the language of the number's country" right={!profile.call_language || profile.call_language === 'auto' ? <Icon name="check" color={t.ok} width={2.4} /> : null}
              onPress={() => up({ call_language: 'auto' }, 'Saved').then(() => setSheet(null))} />
            {Lang.CALL_LANGS.map((code) => <ListItem key={code} title={nativeName(code)} sub={langName(code)} right={code === profile.call_language ? <Icon name="check" color={t.ok} width={2.4} /> : null}
              onPress={() => up({ call_language: code }, 'Saved').then(() => setSheet(null))} />)}
          </ListGroup>
        </Sheet>
      </Screen>
    </KeyboardAvoidingView>
  );
}
