// Screens that need a signed-in user: loads the profile once, and says where to go otherwise.
// A network hiccup keeps you signed in and retries; only a rejected session sends you to sign-in.
import { useEffect, useState } from 'react';
import { useApp } from './state';

export function useSession(): 'loading' | 'welcome' | 'ok' {
  const { api, signedIn, setSignedIn, profile, loadMe, toast } = useApp();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!api || !signedIn || profile) return;
    let t: any;
    loadMe().catch((e) => {
      if (e?.code === 'unauthorized' || !api.getSession()) { setSignedIn(false); toast(e?.message || 'Sign in again.'); return; }
      if (attempt === 0) toast('No connection. Trying again…');
      t = setTimeout(() => setAttempt((n) => n + 1), 3000);
    });
    return () => clearTimeout(t);
  }, [api, signedIn, profile, loadMe, toast, attempt, setSignedIn]);
  if (!api || !signedIn) return 'welcome';
  return profile ? 'ok' : 'loading';
}
