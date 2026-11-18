// Saved numbers to call again. Added from a result with "Add to contacts". Kept on this phone.
import { store } from './store';

export interface Contact { name: string; number: string; saved?: boolean }
const KEY = 'dialess-contacts';
const digits = (n: string | null | undefined) => String(n || '').replace(/[^0-9]/g, '');

export function contacts(): Contact[] { return store.get(KEY) || []; }
export function hasContact(num: string) { const d = digits(num); return !!d && contacts().some((x) => digits(x.number) === d); }
export function addContact(name: string, num: string) {
  const list = contacts().filter((x) => digits(x.number) !== digits(num));
  list.unshift({ name: (name || '').trim() || num, number: num });
  store.set(KEY, list.slice(0, 100));
}
export function removeContact(num: string) { store.set(KEY, contacts().filter((x) => digits(x.number) !== digits(num))); }

/** Saved numbers first, then numbers called recently that are not saved. */
export function pickable(calls: { to_e164: string | null; business_name: string | null }[]): Contact[] {
  const seen = new Set<string>();
  const out: Contact[] = contacts().map((x) => { seen.add(digits(x.number)); return { ...x, saved: true }; });
  for (const c of calls) {
    const d = digits(c.to_e164);
    if (!d || seen.has(d) || out.length >= 40) continue;
    seen.add(d);
    out.push({ name: c.business_name || '', number: c.to_e164 || '', saved: false });
  }
  return out;
}
