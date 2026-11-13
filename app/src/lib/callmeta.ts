// Pin, rename and archive for calls in the history. Kept on this phone.
import { store } from './store';

export interface CallMeta { pinned?: boolean; title?: string; archived?: boolean }
const KEY = 'dialess-call-meta';
export function allMeta(): Record<string, CallMeta> { return store.get(KEY) || {}; }
export function setMeta(id: string, patch: Partial<CallMeta>) {
  const all = allMeta();
  all[id] = { ...(all[id] || {}), ...patch };
  store.set(KEY, all);
}
export function dropMeta(id: string) { const all = allMeta(); delete all[id]; store.set(KEY, all); }
