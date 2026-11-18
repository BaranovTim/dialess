// App-wide state: the backend (live server or demo), the signed-in user, settings and theme.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';
import { init, type Api, type Call, type CallerId, type Identity, type Profile } from './api';
import { loadStore, store } from './store';
import { dark, light, type Theme } from '../ui/theme';

export type ThemePref = 'light' | 'dark' | 'system';
export interface Settings { mode: 'demo' | 'live'; serverUrl: string; askTimeout: number; theme: ThemePref }

// The live Dialess server. EXPO_PUBLIC_DIALESS_SERVER overrides it (e.g. a local tunnel).
export const DEFAULT_SERVER = (process.env.EXPO_PUBLIC_DIALESS_SERVER || 'https://www.dialess.live').trim().replace(/\/+$/, '');
function defaults(): Settings {
  return { mode: 'live', serverUrl: DEFAULT_SERVER, askTimeout: 30, theme: 'light' };
}

interface Ctx {
  ready: boolean;
  bootError: string | null;
  api: Api | null;
  settings: Settings;
  saveSettings(patch: Partial<Settings>): Promise<void>;
  profile: Profile | null;
  setProfile(p: Profile | null): void;
  callerId: CallerId | null;
  setCallerId(c: CallerId | null): void;
  calls: Call[];
  refreshCalls(): Promise<void>;
  loadMe(): Promise<void>;
  identity: Identity | null;
  setIdentity(i: Identity | null): void;
  signedIn: boolean;
  setSignedIn(v: boolean): void;
  t: Theme;
  toast(msg: string): void;
  toastMsg: string | null;
  // Remembers per-call UI choices (skip clarify, blocked alternatives, pending group).
  extra: Record<string, any>;
}
const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);
export const useTheme = () => useContext(AppCtx).t;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [api, setApi] = useState<Api | null>(null);
  const [settings, setSettings] = useState<Settings>(defaults());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [callerId, setCallerId] = useState<CallerId | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [calls, setCalls] = useState<Call[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<any>(null);
  const extra = useRef<Record<string, any>>({}).current;
  const scheme = useColorScheme();

  const boot = useCallback(async (s: Settings) => {
    setBootError(null);
    setProfile(null); setCallerId(null); setCalls([]); setIdentity(null);
    try {
      const a = await init({ demo: s.mode === 'demo', serverUrl: s.serverUrl, askTimeout: s.askTimeout });
      setApi(a);
      setSignedIn(!!a.getSession());
    } catch (e: any) {
      setBootError(e?.message || 'Could not start.');
      const a = await init({ demo: true, askTimeout: s.askTimeout });
      setApi(a);
      setSignedIn(!!a.getSession());
    }
  }, []);

  useEffect(() => {
    (async () => {
      await loadStore();
      const s = { ...defaults(), ...(store.get<Partial<Settings>>('settings') || {}) };
      setSettings(s);
      await boot(s);
      setReady(true);
    })();
  }, [boot]);

  const saveSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    store.set('settings', next);
    if (patch.mode !== undefined || patch.serverUrl !== undefined || patch.askTimeout !== undefined) await boot(next);
  }, [settings, boot]);

  const refreshCalls = useCallback(async () => {
    if (!api || !api.getSession()) return;
    try { setCalls(await api.listCalls()); } catch { /* the list is not critical */ }
  }, [api]);

  const loadMe = useCallback(async () => {
    if (!api) return;
    const [p, c, list, idc] = await Promise.all([api.getProfile(), api.getCallerId(), api.listCalls(), api.identity().catch(() => null)]);
    setIdentity(idc);
    setProfile(p || ({} as Profile));
    setCallerId(c);
    setCalls(list);
  }, [api]);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3600);
  }, []);

  const t = settings.theme === 'dark' || (settings.theme === 'system' && scheme === 'dark') ? dark : light;

  const value = useMemo<Ctx>(() => ({
    ready, bootError, api, settings, saveSettings, profile, setProfile, callerId, setCallerId, calls, refreshCalls, loadMe,
    identity, setIdentity, signedIn, setSignedIn, t, toast, toastMsg, extra,
  }), [ready, bootError, api, settings, saveSettings, profile, callerId, calls, refreshCalls, loadMe, identity, signedIn, t, toast, toastMsg, extra]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

// Helpers derived from the profile
export function useCallerInfo() {
  const { profile, callerId } = useApp();
  const own = !!(callerId && (callerId as any).twilio_caller_id_sid !== 'dialess');
  return {
    // Calls can always start: without a verified number of your own they come from the Dialess number.
    canCall: true,
    ownNumber: own,
    callerText: own ? 'Your number ' + callerId!.phone_e164 : 'The Dialess number',
    showOriginal: !profile || profile.show_original !== false,
    firstName: ((profile && profile.display_name) || '').trim().split(/\s+/)[0] || 'there',
  };
}
