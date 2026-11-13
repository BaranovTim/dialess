// Speak instead of typing. Uses expo-speech-recognition (on-device speech to text).
// In Expo Go that native module is missing, so we say to use the keyboard's own mic instead.
import { useSyncExternalStore } from 'react';

let Mod: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Mod = require('expo-speech-recognition').ExpoSpeechRecognitionModule;
} catch { Mod = null; }

const SPEECH_LANG: Record<string, string> = { en: 'en-GB', lt: 'lt-LT', uk: 'uk-UA', ru: 'ru-RU', pl: 'pl-PL', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', tr: 'tr-TR',
  ar: 'ar-SA', hi: 'hi-IN', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', vi: 'vi-VN', lv: 'lv-LV', et: 'et-EE' };

let activeId: string | null = null;
let subs: { remove(): void }[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function useDictation() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => activeId);
}

export function stopDictation() {
  if (!activeId) return;
  try { Mod?.stop(); } catch { /* already stopped */ }
  subs.forEach((s) => s.remove()); subs = [];
  activeId = null; emit();
}

// Returns an error message to show, or null when listening started.
export function startDictation(id: string, lang: string, onText: (text: string) => void): string | null {
  if (!Mod) return 'Tap the mic on your keyboard to speak. (Voice input here needs the Dialess build, not Expo Go.)';
  stopDictation();
  activeId = id; emit();
  subs.push(Mod.addListener('result', (e: any) => { const r = e?.results?.[0]; if (r) onText(r.transcript); }));
  subs.push(Mod.addListener('end', () => { if (activeId === id) { subs.forEach((s) => s.remove()); subs = []; activeId = null; emit(); } }));
  subs.push(Mod.addListener('error', () => { if (activeId === id) stopDictation(); }));
  Mod.requestPermissionsAsync().then((p: any) => {
    if (!p?.granted) { stopDictation(); return; }
    if (activeId !== id) return;
    try { Mod.start({ lang: SPEECH_LANG[lang] || 'en-GB', interimResults: true, continuous: true }); } catch { stopDictation(); }
  }).catch(() => stopDictation());
  return null;
}
