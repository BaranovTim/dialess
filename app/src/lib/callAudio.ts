// Live call audio in the app: the ringing tone while the phone rings, then both sides of the call
// (the business and Dialess) as they speak. Same server socket as the website (web/js/listen.js);
// the sound itself plays in a small native module (modules/live-audio). Nothing is recorded.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { LiveAudio } from '../../modules/live-audio';
import type { Api, Call } from './api';
import { store } from './store';

const MUTE_KEY = 'listen-muted';
const LIVE = ['confirmed', 'ringing', 'in_call', 'waiting_for_user'];

export type CallAudio = { available: boolean; muted: boolean; toggle: () => void };

export function useCallAudio(api: Api | null, call: Call | null | undefined): CallAudio {
  const [muted, setMuted] = useState<boolean>(() => store.get<boolean>(MUTE_KEY) === true);
  const available = !!LiveAudio; // the ringing plays in demo and simulation too; the call audio only on real calls
  const live = !!call && LIVE.includes(call.status);
  const id = live ? call!.id : null;
  const ringing = live && (call!.status === 'confirmed' || call!.status === 'ringing') && call!.speaking !== 'user';
  const [active, setActive] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);

  // The engine runs while a live call is open on screen.
  useEffect(() => {
    const la = LiveAudio;
    if (!la || !id || !active) return;
    la.start();
    return () => { la.setRinging(false); la.stop(); };
  }, [id, active]);

  useEffect(() => { LiveAudio?.setMuted(muted); }, [muted, id, active]);
  useEffect(() => { if (id && active) LiveAudio?.setRinging(ringing); }, [ringing, id, active]);

  // The socket: frames are "0" (business) or "1" (Dialess) + base64 mu-law.
  const paused = useRef(false);
  paused.current = call?.speaking === 'user';
  useEffect(() => {
    if (!LiveAudio || !id || !active || !api || api.simulate || !api.accessToken || !api.serverUrl) return;
    let stop = false, ws: WebSocket | null = null, timer: any = null, tries = 0;
    const open = async () => {
      if (stop) return;
      let token = '';
      try { token = await api.accessToken!(); } catch { return; }
      if (stop) return;
      const url = api.serverUrl!().replace(/^http/, 'ws') + '/calls/' + encodeURIComponent(id) + '/listen';
      const s = new WebSocket(url);
      ws = s;
      s.onopen = () => s.send(JSON.stringify({ token }));
      s.onmessage = (m) => {
        const d = m.data;
        if (typeof d !== 'string' || paused.current) return;
        const c = d.charCodeAt(0);
        if (c === 48 || c === 49) { tries = 0; LiveAudio!.push(c - 48, d.slice(1)); }
      };
      s.onclose = (e) => {
        if (stop || ws !== s) return;
        ws = null;
        // 4403 not yours, 4410 call over: don't try again. Otherwise a network blip: reconnect.
        if (e.code !== 4403 && e.code !== 4410 && tries < 20) {
          tries++;
          timer = setTimeout(open, Math.min(8000, 600 * tries));
        }
      };
      s.onerror = () => {};
    };
    open();
    return () => { stop = true; clearTimeout(timer); try { ws?.close(); } catch {} ws = null; };
  }, [id, active, api]);

  const toggle = useCallback(() => {
    setMuted((m) => { store.set(MUTE_KEY, !m); return !m; });
  }, []);

  return { available, muted, toggle };
}
