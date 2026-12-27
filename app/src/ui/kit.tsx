// Shared building blocks for every screen.
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextProps, type TextStyle, type ViewStyle, type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import { useApp, useTheme } from '../lib/state';
import { font, weight, type Weight } from './theme';
import { Icon, Mark } from './icons';
import { Backdrop, Glass, NATIVE_GLASS } from './glass';
import { initials, STATUS, statusKey, type Tone } from '../lib/format';
import { getAvatar } from '../lib/avatar';
import type { Call } from '../lib/api';
import { startDictation, stopDictation, useDictation } from '../lib/dictation';

export function tap() { Haptics.selectionAsync().catch(() => {}); }

export function T({ w = 400, size = 15, color, style, ...p }: TextProps & { w?: Weight; size?: number; color?: string }) {
  const t = useTheme();
  return <Text {...p} style={[{ fontFamily: font[w], fontWeight: weight[w], fontSize: size, lineHeight: Math.round(size * 1.35), letterSpacing: size >= 20 ? -0.4 : -0.1, color: color || t.text }, style]} />;
}
export const H1 = (p: TextProps) => <T w={500} size={30} {...p} style={[{ lineHeight: 35, letterSpacing: -0.9 }, p.style]} />;
export const H2 = (p: TextProps) => <T w={500} size={22} {...p} style={[{ lineHeight: 27, letterSpacing: -0.5 }, p.style]} />;
export function H3(p: TextProps) {
  const t = useTheme();
  return <T w={500} size={12} color={t.muted} {...p} style={[{ textTransform: 'uppercase', letterSpacing: 0.9 }, p.style]} />;
}
export function Small(p: TextProps & { color?: string }) { const t = useTheme(); return <T size={13} color={p.color || t.muted} {...p} />; }
export function Sub(p: TextProps) { const t = useTheme(); return <T size={15} color={t.text2} {...p} />; }

// Liquid Glass surfaces carry their own depth, so the old drop shadow is gone. Kept as a no-op for
// screens that still spread it into a style (a shadow on a translucent view would also shadow the text).
export function shadow(_t?: unknown): ViewStyle {
  return {};
}

export function Screen({ children, scroll = true, footer, header, pad = 20, tabs, refKey }: {
  children: React.ReactNode; scroll?: boolean; footer?: React.ReactNode; header?: React.ReactNode; pad?: number; tabs?: boolean; refKey?: React.Ref<any>;
}) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: ins.top }}>
      <Backdrop />
      {header}
      {scroll ? (
        <ScrollView ref={refKey} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: pad, paddingTop: 6, paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      ) : <View style={{ flex: 1 }}>{children}</View>}
      {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: Math.max(ins.bottom, 14) }}>{footer}</View> : null}
    </View>
  );
}

export function TopBar({ title, left = 'back', right, onLeft }: { title?: string; left?: 'back' | 'x' | null; right?: React.ReactNode; onLeft?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10, gap: 10 }}>
      {left ? <IconBtn name={left} onPress={onLeft || (() => (router.canGoBack() ? router.back() : router.replace('/')))} /> : <View style={{ width: 40 }} />}
      <T w={700} size={17} style={{ flex: 1, textAlign: 'center' }} numberOfLines={1}>{title || ''}</T>
      {right || <View style={{ width: 40 }} />}
    </View>
  );
}

export function IconBtn({ name, onPress, ghost, size = 40, color, label }: { name: string; onPress?: () => void; ghost?: boolean; size?: number; color?: string; label?: string }) {
  const t = useTheme();
  const box: ViewStyle = { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' };
  return (
    <Pressable onPress={() => { tap(); onPress?.(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ opacity: ghost && pressed ? 0.6 : 1, transform: [{ scale: pressed && !ghost ? 0.92 : 1 }] })}>
      {ghost ? <View style={box}><Icon name={name} color={color || t.text} /></View>
        : <Glass interactive style={box}><Icon name={name} color={color || t.text} /></Glass>}
    </Pressable>
  );
}

export function TabBar() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const path = usePathname();
  const tabs: [string, string, string][] = [['/', 'phone', 'Call'], ['/history', 'history', 'History'], ['/settings', 'settings', 'Settings']];
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: Math.max(ins.bottom, 10) }}>
      <Glass style={{ flexDirection: 'row', justifyContent: 'space-around', padding: 5, borderRadius: 999 }}>
        {tabs.map(([href, icon, label]) => {
          const on = path === href;
          return (
            <Pressable key={href} onPress={() => { if (!on) { tap(); router.replace(href as any); } }}
              style={{ alignItems: 'center', flex: 1, gap: 2, paddingVertical: 7, borderRadius: 999, backgroundColor: on ? t.surface2 : 'transparent' }}>
              <Icon name={icon} color={on ? t.text : t.muted} />
              <T w={600} size={11} color={on ? t.text : t.muted}>{label}</T>
            </Pressable>
          );
        })}
      </Glass>
    </View>
  );
}

type BtnKind = 'primary' | 'secondary' | 'danger' | 'ghost';
export function Btn({ title, icon, onPress, kind = 'primary', small, disabled, style, busy: busyProp }: {
  title: string; icon?: string; onPress?: () => any; kind?: BtnKind; small?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; busy?: boolean;
}) {
  const t = useTheme();
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  // Primary and danger are tinted ("prominent") glass; secondary is plain glass; ghost has no surface.
  // Native glass renders wrongly under opacity < 1, so a disabled glass button drops its tint and
  // greys its label instead of fading.
  const off = !!disabled && kind !== 'ghost';
  const tint = off ? undefined : kind === 'primary' ? t.text : kind === 'danger' ? t.end : undefined;
  const fg = off ? t.muted : kind === 'primary' ? t.bg : kind === 'danger' ? '#fff' : t.text;
  const working = busy || busyProp;
  const box: ViewStyle = {
    height: small ? 40 : 54, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: small ? 16 : 20,
  };
  const content = (
    <>
      {icon ? <Icon name={icon} size={small ? 16 : 20} color={working ? 'transparent' : fg} /> : null}
      <T w={700} size={small ? 14 : 16} color={working ? 'transparent' : fg}>{title}</T>
      {working ? <Skeleton radius={999} /> : null}
    </>
  );
  return (
    <Pressable disabled={disabled || working}
      onPress={async () => {
        tap();
        if (!onPress) return;
        setBusy(true);
        try { await onPress(); } catch (e: any) { toast(e?.message || 'Something went wrong.'); } finally { setBusy(false); }
      }}
      style={({ pressed }) => [{
        opacity: kind === 'ghost' && (disabled || pressed) ? (disabled ? 0.4 : 0.6) : 1, alignSelf: small ? 'flex-start' : 'stretch',
        transform: [{ scale: pressed && kind !== 'ghost' ? 0.97 : 1 }],
      }, style]}>
      {kind === 'ghost' ? <View style={box}>{content}</View> : (
        // ChatGPT-style: a solid pill for the main action, a white pill with a hairline border for the rest.
        <View style={[box, {
          backgroundColor: tint || (t.dark ? '#1E1E21' : '#FFFFFF'),
          borderWidth: tint ? 0 : StyleSheet.hairlineWidth * 2, borderColor: t.dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)',
          overflow: 'hidden',
        }]}>{content}</View>
      )}
    </Pressable>
  );
}

// A glass card. `ring` draws a coloured outline on top (selected option, waiting for your answer).
export function Card({ children, style, pad = 16, ring, ringWidth = 2, kind }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; pad?: number; ring?: string | null; ringWidth?: number; kind?: 'regular' | 'thick';
}) {
  return (
    <Glass kind={kind} style={[{ borderRadius: 26, padding: pad }, style]}>
      {children}
      {ring ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 26, borderWidth: ringWidth, borderColor: ring }} /> : null}
    </Glass>
  );
}

export function toneColors(t: ReturnType<typeof useTheme>, tone: Tone) {
  if (tone === 'ok') return [t.okSoft, t.ok];
  if (tone === 'warn') return [t.warnSoft, t.warn];
  if (tone === 'bad') return [t.badSoft, t.bad];
  return [t.accentSoft, t.accent];
}
export function Pill({ tone = 'info', label, icon, live }: { tone?: Tone; label: string; icon?: string; live?: boolean }) {
  const t = useTheme();
  const [bg, fg] = toneColors(t, tone);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: bg, alignSelf: 'center' }}>
      {live ? <Blink color={fg} /> : null}
      {icon ? <Icon name={icon} size={13} color={fg} width={2.2} /> : null}
      <T w={700} size={12} color={fg}>{label}</T>
    </View>
  );
}
export function StatusPill({ call }: { call: Call }) {
  const k = statusKey(call);
  const s = STATUS[k] || STATUS.draft;
  return <Pill tone={s[0]} label={s[1]} live={k === 'live'} />;
}
function Blink({ color }: { color: string }) {
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([Animated.timing(a, { toValue: 0.25, duration: 600, useNativeDriver: true }), Animated.timing(a, { toValue: 1, duration: 600, useNativeDriver: true })]));
    loop.start(); return () => loop.stop();
  }, [a]);
  return <Animated.View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color, opacity: a }} />;
}

export function Avatar({ name, size = 44, round }: { name?: string | null; size?: number; round?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: round ? size / 2 : size * 0.32, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
      <T w={700} size={size < 36 ? 12.5 : 15} color={t.text2}>{initials(name)}</T>
    </View>
  );
}
export function AiAvatar({ size = 32 }: { size?: number }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center' }}>
      <Mark size={size * 0.62} color={t.bg} />
    </View>
  );
}

export function Chip({ label, onPress, selected, icon, soft }: { label: string; onPress?: () => void; selected?: boolean; icon?: string; soft?: boolean }) {
  const t = useTheme();
  const box: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 };
  const inner = (
    <>
      {icon ? <Icon name={icon} size={15} color={selected ? t.bg : t.text} /> : null}
      <T w={600} size={14} color={selected ? t.bg : t.text}>{label}</T>
    </>
  );
  return (
    <Pressable onPress={() => { tap(); onPress?.(); }} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: pressed && soft && !selected ? 0.7 : 1 })}>
      {selected ? <Glass interactive tint={t.text} style={box}>{inner}</Glass>
        : soft ? <View style={[box, { backgroundColor: t.surface2 }]}>{inner}</View>
        : <Glass interactive style={box}>{inner}</Glass>}
    </Pressable>
  );
}

export function Notice({ tone = 'info', icon, children, style }: { tone?: Tone; icon: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const [bg, fg] = toneColors(t, tone);
  return (
    <View style={[{ flexDirection: 'row', gap: 10, padding: 13, borderRadius: 16, backgroundColor: bg }, style]}>
      <Icon name={icon} size={18} color={tone === 'info' ? t.text : fg} />
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <T size={13.5}>{children}</T> : children}</View>
    </View>
  );
}

export function Row({ children, style, gap = 12 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}
export function Divider() { const t = useTheme(); return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.line, marginVertical: 12 }} />; }

export function ListGroup({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <Glass style={[{ borderRadius: 26, overflow: 'hidden' }, style]}>
      {items.map((c, i) => <View key={i} style={i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line, marginLeft: 16 } : null}>{c}</View>)}
    </Glass>
  );
}
export function ListItem({ icon, title, sub, right, onPress, danger, left }: { icon?: string; title: string; sub?: string; right?: React.ReactNode; onPress?: () => void; danger?: boolean; left?: React.ReactNode }) {
  const t = useTheme();
  const body = (
    <Row style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
      {left || (icon ? <Icon name={icon} color={danger ? t.bad : t.text2} /> : null)}
      <View style={{ flex: 1 }}>
        <T w={600} color={danger ? t.bad : t.text}>{title}</T>
        {sub ? <Small numberOfLines={2}>{sub}</Small> : null}
      </View>
      {right}
    </Row>
  );
  return onPress ? <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ backgroundColor: pressed ? t.surface2 : 'transparent' })}>{body}</Pressable> : body;
}

export function Switch({ on }: { on: boolean }) {
  const t = useTheme();
  return (
    <View style={{ width: 50, height: 30, borderRadius: 15, backgroundColor: on ? t.ok : t.surface3, padding: 3, alignItems: on ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.08)' }} />
    </View>
  );
}

export function Seg<V extends string>({ value, options, onChange }: { value: V; options: [V, string, string?][]; onChange: (v: V) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.surface2, borderRadius: 999, padding: 4 }}>
      {options.map(([v, label, icon]) => {
        const on = v === value;
        return (
          <Pressable key={v} onPress={() => { tap(); onChange(v); }}
            style={[{ flex: 1, height: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
              on ? { backgroundColor: t.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: t.line } : null]}>
            {icon ? <Icon name={icon} size={15} color={on ? t.text : t.text2} /> : null}
            <T w={600} size={14} color={on ? t.text : t.text2}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, style, ...p }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.field, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 11, borderWidth: 1, borderColor: t.dark ? t.line : t.rim }, style as any]}>
      <T w={600} size={12} color={t.muted}>{label}</T>
      <TextInput placeholderTextColor={t.muted} {...p} style={{ fontFamily: font[500], fontSize: 17, color: t.text, paddingVertical: 2 }} />
    </View>
  );
}

// A one-line input with a mic and a send button (hints, answers, ready answers).
// Inside a card it is an inset field; `glass` makes it a floating glass capsule of its own.
export function InputBar({ placeholder, onSend, autoFocus, icon = 'send', clearOnSend = true, glass }: { placeholder: string; onSend: (text: string) => any; autoFocus?: boolean; icon?: string; clearOnSend?: boolean; glass?: boolean }) {
  const t = useTheme();
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useApp();
  const send = async () => {
    const text = v.trim();
    if (!text || busy) return;
    stopDictation();
    setBusy(true);
    try { await onSend(text); if (clearOnSend) setV(''); } catch (e: any) { toast(e?.message || 'Something went wrong.'); } finally { setBusy(false); }
  };
  const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingLeft: 16, paddingRight: 5, height: glass ? 52 : 48 };
  const inner = (
    <>
      <TextInput value={v} onChangeText={setV} placeholder={placeholder} placeholderTextColor={t.muted} autoFocus={autoFocus} returnKeyType="send" onSubmitEditing={send}
        style={{ flex: 1, fontFamily: font[500], fontSize: 15, color: t.text }} />
      <MicBtn value={v} onText={setV} size={36} />
      <Pressable onPress={send} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center', opacity: v.trim() ? 1 : 0.35 }}>
        {busy ? <ActivityIndicator color={t.bg} size="small" /> : <Icon name={icon} size={17} color={t.bg} width={2.2} />}
      </Pressable>
    </>
  );
  if (glass) return <Glass style={row}>{inner}</Glass>;
  return <View style={[row, { backgroundColor: t.field, borderWidth: 1, borderColor: t.dark ? t.line : t.rim }]}>{inner}</View>;
}

export function MicBtn({ value, onText, size = 40 }: { value: string; onText: (s: string) => void; size?: number }) {
  const t = useTheme();
  const { toast, profile } = useApp();
  const id = useRef(Math.random().toString(36)).current;
  const active = useDictation() === id;
  const base = useRef('');
  return (
    <Pressable
      onPress={() => {
        tap();
        if (active) return stopDictation();
        base.current = value ? value.replace(/\s+$/, '') + ' ' : '';
        const err = startDictation(id, (profile && profile.app_language) || 'en', (text) => onText(base.current + text.replace(/^\s+/, '')));
        if (err) toast(err);
      }}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? t.bad : 'transparent' }}>
      <Icon name="mic" size={size > 38 ? 22 : 19} color={active ? '#fff' : t.text2} />
    </Pressable>
  );
}

export function Toast() {
  const { toastMsg } = useApp();
  const t = useTheme();
  const ins = useSafeAreaInsets();
  if (!toastMsg) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 20, right: 20, top: ins.top + 8, alignItems: 'center' }}>
      <Glass kind="thick" style={{ paddingHorizontal: 18, paddingVertical: 12, borderRadius: 22 }}>
        <T w={600} size={14} style={{ textAlign: 'center' }}>{toastMsg}</T>
      </Glass>
    </View>
  );
}

export function Spinner({ color }: { color?: string }) { const t = useTheme(); return <ActivityIndicator color={color || t.text} />; }

// The breathing Dialess orb: a dark glass sphere with the mark inside.
export function Orb({ size = 96, pulse = true }: { size?: number; pulse?: boolean }) {
  const t = useTheme();
  const s = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!pulse) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(s, { toValue: 1.06, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(s, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start(); return () => loop.stop();
  }, [s, pulse]);
  return (
    <Animated.View style={{ transform: [{ scale: s }], width: size, height: size }}>
      <Glass tint={t.text} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {/* The fallback has no real refraction, so it gets a soft specular highlight instead. */}
        {NATIVE_GLASS ? null : <View pointerEvents="none" style={{ position: 'absolute', top: size * 0.06, left: size * 0.2, width: size * 0.6, height: size * 0.32, borderRadius: size, backgroundColor: 'rgba(255,255,255,0.16)' }} />}
        <Mark size={size * 0.56} color={t.bg} />
      </Glass>
    </Animated.View>
  );
}

// Animated sound bars
export function Wave({ bars = 5, height = 22, color }: { bars?: number; height?: number; color?: string }) {
  const t = useTheme();
  const vals = useRef(Array.from({ length: bars }, () => new Animated.Value(0.3))).current;
  useEffect(() => {
    const loops = vals.map((v, i) => Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 380 + (i % 3) * 140, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.25, duration: 380 + (i % 3) * 140, useNativeDriver: true }),
    ])));
    loops.forEach((l, i) => setTimeout(() => l.start(), i * 90));
    return () => loops.forEach((l) => l.stop());
  }, [vals]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height }}>
      {vals.map((v, i) => <Animated.View key={i} style={{ width: 3, height, borderRadius: 2, backgroundColor: color || t.text, transform: [{ scaleY: v }] }} />)}
    </View>
  );
}

// The loading look for a button: a soft grey bar with a light sweeping across, shown the moment it's tapped.
export function Skeleton({ radius = 999 }: { radius?: number }) {
  const t = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(x, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [x]);
  return (
    <View pointerEvents="none" onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden', backgroundColor: t.dark ? 'rgba(255,255,255,0.10)' : 'rgba(118,118,128,0.18)' }]}>
      <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: Math.max(60, w * 0.45), backgroundColor: t.dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.7)', opacity: 0.9,
        transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-Math.max(60, w * 0.45), w] }) }] }} />
    </View>
  );
}

export function Wordmark() {
  const t = useTheme();
  return <Row gap={8}><Mark size={22} color={t.text} /><T w={800} size={20} style={{ letterSpacing: -0.4 }}>Dialess</T></Row>;
}

export const Bold = ({ children }: { children: React.ReactNode }) => <Text style={{ fontFamily: font[600], fontWeight: '600' }}>{children}</Text>;
export type { TextStyle };

// A floating glass sheet for small edits.
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.scrim }} />
        <Glass kind="thick" style={{ marginHorizontal: 8, marginBottom: Math.max(ins.bottom - 6, 8), borderRadius: 34, padding: 20, paddingTop: 10, maxHeight: '88%' }}>
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.surface3, marginBottom: 12 }} />
          <Row style={{ marginBottom: 14 }}><H2 style={{ flex: 1 }}>{title}</H2><IconBtn name="x" onPress={onClose} size={34} /></Row>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
        </Glass>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Bubble({ who, text, orig, mine, ai, name, hint, time }: { who: string; text: string; orig?: string | null; mine?: boolean; ai?: boolean; name?: string; hint?: boolean; time?: string }) {
  const t = useTheme();
  const bg = mine ? t.youBubble : ai ? t.aiBubble : t.themBubble;
  const ink = mine ? t.youInk : t.text;
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '88%', marginVertical: 5 }}>
      {!mine ? (ai ? <AiAvatar size={30} /> : <Avatar name={name} size={30} />) : null}
      <View style={{ flexShrink: 1, alignItems: mine ? 'flex-end' : 'flex-start' }}>
        <Small style={{ marginBottom: 3, marginHorizontal: 4 }}>{who}{time ? '  ' + time : ''}</Small>
        <View style={[{ backgroundColor: bg, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20 }, mine ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 },
          ai ? { borderWidth: 1, borderColor: t.dark ? t.line : t.rim } : null, hint ? { opacity: 0.85 } : null]}>
          <T w={500} color={ink}>{text}</T>
          {orig ? <T size={12.5} color={mine ? t.youInk : t.muted} style={{ fontStyle: 'italic', marginTop: 4, opacity: mine ? 0.65 : 1 }}>{orig}</T> : null}
        </View>
      </View>
    </View>
  );
}

export function SysLine({ icon, text, tone }: { icon: string; text: string; tone?: Tone }) {
  const t = useTheme();
  const color = tone === 'ok' ? t.ok : tone === 'warn' ? t.warn : tone === 'bad' ? t.bad : t.muted;
  return (
    <Row gap={6} style={{ alignSelf: 'center', marginVertical: 7, paddingHorizontal: 12, maxWidth: '92%' }}>
      <Icon name={icon} size={14} color={color} />
      <T size={12.5} w={600} color={color} style={{ flexShrink: 1, textAlign: 'center' }}>{text}</T>
    </Row>
  );
}

// The signed-in user's avatar: the icon they picked, or their initials.
export function UserAvatar({ size = 38, icon }: { size?: number; icon?: string | null }) {
  const t = useTheme();
  const { profile } = useApp();
  const pick = icon !== undefined ? icon : getAvatar(profile?.id);
  if (!pick) return <Avatar name={profile?.display_name || 'You'} size={size} round />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={pick} size={size * 0.5} color={t.bg} />
    </View>
  );
}

// Top of the home screen: the logo always takes you to a new call, the menu under it opens the
// side panel (scheduled calls + history), and your picture opens settings.
export function AppHeader({ right, onMenu }: { right?: React.ReactNode; onMenu?: () => void }) {
  const t = useTheme();
  const path = usePathname();
  return (
    <Row style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 6, alignItems: 'flex-start' }}>
      <View style={{ flex: 1, gap: 18 }}>
        <Pressable onPress={() => { tap(); const fresh = String(Date.now()); if (path !== '/') router.dismissTo({ pathname: '/', params: { fresh } }); else router.setParams({ fresh }); }} hitSlop={8} accessibilityLabel="New call"><Wordmark /></Pressable>
        <View style={{ alignSelf: 'flex-start' }}>
          <IconBtn name="menu" size={42} label="Scheduled calls and history" onPress={() => (onMenu ? onMenu() : router.push('/history'))} />
        </View>
      </View>
      {right}
      <Pressable onPress={() => { tap(); router.push('/settings'); }} hitSlop={8} style={{ marginLeft: 10 }}><UserAvatar /></Pressable>
    </Row>
  );
}
