// A small synchronous key-value store, saved to AsyncStorage in the background.
// The data layer was written for localStorage (synchronous), so we load everything once at start.
import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'dialess:';
const mem = new Map<string, unknown>();

export const store = {
  get<T = any>(k: string): T | null {
    return mem.has(k) ? (mem.get(k) as T) : null;
  },
  set(k: string, v: unknown) {
    mem.set(k, v);
    AsyncStorage.setItem(PREFIX + k, JSON.stringify(v)).catch(() => {});
  },
  del(k: string) {
    mem.delete(k);
    AsyncStorage.removeItem(PREFIX + k).catch(() => {});
  },
};

export async function loadStore() {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    const pairs = await AsyncStorage.multiGet(keys);
    for (const [k, v] of pairs) {
      if (v == null) continue;
      try { mem.set(k.slice(PREFIX.length), JSON.parse(v)); } catch { /* skip */ }
    }
  } catch { /* storage not available: start empty */ }
}
