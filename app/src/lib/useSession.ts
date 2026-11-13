// Screens that need a signed-in user: loads the profile once, and says where to go otherwise.
import { useEffect, useState } from 'react';
import { useApp } from './state';

export function useSession(): 'loading' | 'welcome' | 'ok' {
  const { api, signedIn, profile, loadMe, toast } = useApp();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!api || !signedIn || profile || failed) return;
    loadMe().catch((e) => { setFailed(true); toast(e?.message || 'Could not load your data.'); });
  }, [api, signedIn, profile, failed, loadMe, toast]);
  if (!api || !signedIn || failed) return 'welcome';
  return profile ? 'ok' : 'loading';
}
