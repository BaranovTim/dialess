// Calling up to 3 places at once: a "group" is a few calls with the same request, kept on this phone.
import { store } from './store';
import type { Api, Call } from './api';

export interface Group { id: string; ids: string[]; text: string; created_at: string; picked: { from: string; call: string } | null; released: string[] }
export function groups(): Record<string, Group> { return store.get('dialess-groups') || {}; }
export function saveGroup(g: Group) { const all = groups(); all[g.id] = g; store.set('dialess-groups', all); }

export const DEMO_PLACES: [string, string][] = [['Restoranas Ąžuolas', '+370 5 210 1401'], ['Bistro Linas', '+370 5 210 1402'], ['Vyno namai Rūta', '+370 5 210 1403']];
export const VALENTINE = 'Book a table for two for Valentine’s Day dinner.';

/** Only questions to ask (prices, opening hours): there is nothing to hold or book. */
export const isAsk = (c: Call) => ['info', 'personal'].includes(c.agent_notes?.kind);

// Returns where to go next: a call (clarify questions or blocked) or the group.
export async function draftGroup(api: Api, text: string, places: { to: string; business: string }[], extra: Record<string, any>, replaces?: string): Promise<string> {
  const first = await api.draft(text, places[0].to, places[0].business, replaces, undefined, { hold: true });
  const cq = (first.call.agent_notes && first.call.agent_notes.clarify) || first.clarify || [];
  if (first.blocked) { extra[first.call.id] = { alternatives: first.alternatives || [] }; return '/call/' + first.call.id; }
  if (cq.length) { extra.pendingGroup = { firstId: first.call.id, places }; return '/call/' + first.call.id; }
  return finishGroup(api, first.call.id, text, places);
}
// The first card is ready: write the others and open them together.
export async function finishGroup(api: Api, firstId: string, text: string, places: { to: string; business: string }[]): Promise<string> {
  const ids = [firstId];
  for (let i = 1; i < places.length; i++) {
    const d = await api.draft(text, places[i].to, places[i].business, undefined, undefined, { hold: true });
    if (!d.blocked) ids.push(d.call.id);
  }
  const g: Group = { id: 'g' + Date.now().toString(36), ids, text, created_at: new Date().toISOString(), picked: null, released: [] };
  saveGroup(g);
  return '/group/' + g.id;
}
