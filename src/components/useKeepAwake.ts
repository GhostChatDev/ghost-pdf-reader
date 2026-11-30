import { useEffect } from 'react';

type Lock = { release: () => Promise<void> };
type WakeNavigator = Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Lock> } };

// Settings → "Keep the screen on" (lib/settings.ts): while it's on and a file is open, the screen doesn't dim or lock.
// The browser lets go of it when the tab is hidden, so it's asked for again when the tab shows. Where the device has no
// Wake Lock (older browsers), nothing happens.
export function useKeepAwake(on: boolean) {
  useEffect(() => {
    const wake = (navigator as WakeNavigator).wakeLock;
    if (!on || !wake) return;
    let alive = true;
    let lock: Lock | null = null;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      wake.request('screen').then((next) => { if (alive) lock = next; else void next.release().catch(() => {}); }).catch(() => { /* not allowed now: try again when shown */ });
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', take);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
