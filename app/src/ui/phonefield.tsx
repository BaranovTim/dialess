// Phone number field: a country-code pop-up, digits only, and a paste button.
// `value`/`onChange` carry the full international number, e.g. "+37369123456".
import React, { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { COUNTRIES, byIso, joinPhone, splitPhone, type Country } from '../lib/countries';
import { store } from '../lib/store';
import { useApp } from '../lib/state';
import { Row, Sheet, Small, T, tap } from './kit';
import { Icon } from './icons';
import { font } from './theme';

function defaultCountry(): Country {
  const saved = store.get<string>('dialess-cc');
  if (saved && byIso(saved)) return byIso(saved)!;
  let reg = '';
  try { reg = (Intl.DateTimeFormat().resolvedOptions().locale.split('-').pop() || '').toUpperCase(); } catch { /* ignore */ }
  return byIso(reg) || COUNTRIES[0];
}

export function PhoneField({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (full: string) => void; autoFocus?: boolean }) {
  const { t, toast } = useApp();
  const init = splitPhone(value, defaultCountry());
  const [c, setC] = useState<Country>(init.c);
  const [local, setLocal] = useState(init.local);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  // Keep in step when the parent sets a new number (e.g. a saved phone).
  useEffect(() => {
    if (value === joinPhone(c[2], local)) return;
    const p = splitPhone(value, c);
    setC(p.c); setLocal(p.local);
  }, [value]);

  const emit = (cc: Country, l: string) => onChange(joinPhone(cc[2], l));
  const fill = (text: string) => {
    const v = String(text || '').replace(/[^\d+]/g, '');
    if (/^(\+|00)/.test(v)) { const p = splitPhone(v, c); setC(p.c); setLocal(p.local); store.set('dialess-cc', p.c[0]); emit(p.c, p.local); }
    else { const d = v.replace(/\D/g, ''); setLocal(d); emit(c, d); }
  };
  const paste = async () => {
    tap();
    const text = await Clipboard.getStringAsync().catch(() => '');
    if (!text.replace(/\D/g, '')) return toast('There is no phone number to paste.');
    fill(text);
  };
  const shown = COUNTRIES.filter((x) => {
    const s = q.trim().toLowerCase().replace(/^\+/, '');
    return !s || x[1].toLowerCase().includes(s) || x[2].startsWith(s) || x[0].toLowerCase() === s;
  });

  return (
    <View style={{ backgroundColor: t.field, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 11, borderWidth: 1, borderColor: t.dark ? t.line : t.rim }}>
      <T w={600} size={12} color={t.muted}>{label}</T>
      <Row gap={8} style={{ marginTop: 2 }}>
        <Pressable onPress={() => { tap(); setQ(''); setOpen(true); }} accessibilityLabel="Country code"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: t.surface2, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
          <T w={600} size={17}>+{c[2]}</T>
          <Icon name="chevd" size={14} color={t.muted} />
        </Pressable>
        <TextInput value={local} autoFocus={autoFocus} keyboardType="number-pad" textContentType="telephoneNumber" autoComplete="tel" placeholder="612 34 567" placeholderTextColor={t.muted}
          onChangeText={(v) => {
            // A pasted full number like "+373 69 123 456" also sets the country.
            if (/^\s*(\+|00)/.test(v) && v.replace(/\D/g, '').length > 6) return fill(v);
            const d = v.replace(/\D/g, ''); setLocal(d); emit(c, d);
          }}
          style={{ flex: 1, fontFamily: font[500], fontSize: 17, color: t.text, paddingVertical: 2 }} />
        <Pressable onPress={paste} hitSlop={8} style={{ padding: 4 }} accessibilityLabel="Paste">
          <Icon name="paste" size={18} color={t.text2} />
        </Pressable>
      </Row>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Country code">
        <View style={{ backgroundColor: t.surface2, borderRadius: 12, paddingHorizontal: 12, height: 40, justifyContent: 'center', marginBottom: 10 }}>
          <TextInput value={q} onChangeText={setQ} placeholder="Country or code" placeholderTextColor={t.muted} autoCorrect={false} style={{ fontFamily: font[500], fontSize: 16, color: t.text }} />
        </View>
        {shown.map((x) => (
          <Pressable key={x[0]} onPress={() => { tap(); setC(x); store.set('dialess-cc', x[0]); emit(x, local); setOpen(false); }}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 0.5, borderColor: t.line }}>
            <T w={x[0] === c[0] ? 700 : 500} style={{ flex: 1 }}>{x[1]}</T>
            <Small>+{x[2]}</Small>
          </Pressable>
        ))}
        {!shown.length ? <Small>No country found.</Small> : null}
      </Sheet>
    </View>
  );
}
