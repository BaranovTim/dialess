// The avatar people pick after creating an account. Kept on this phone, per user.
import { store } from './store';
export const AVATARS = ['user', 'spark', 'sun', 'moon', 'globe', 'msg', 'phone', 'shield', 'bell', 'pin', 'cal', 'brief'];
const key = (uid?: string | null) => 'dialess-avatar:' + (uid || 'me');
export function getAvatar(uid?: string | null): string | null { return store.get<string>(key(uid)); }
export function setAvatar(uid: string | null | undefined, icon: string) { store.set(key(uid), icon); }
