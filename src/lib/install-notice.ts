// The "install PipReader" notice (src/components/InstallPrompt.tsx): who sees it, and how long "Not now" keeps it away.
// Plain functions of the window passed in, with no imports, so tests/install-notice.test.mjs loads this file directly.
export type NoticeKind = 'prompt' | 'ios';

export const NOTICE_DELAY_MS = 2500; // after the page settles, never on the first paint
export const SNOOZE_KEY = 'pipreader.installNoticeSnoozedUntil';
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

type Win = {
  top: unknown;
  matchMedia: (query: string) => { matches: boolean };
  navigator: { userAgent: string; maxTouchPoints?: number; standalone?: boolean };
  location: { protocol: string; hostname: string };
};
type Store = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } | null;

// 'prompt': the browser saved its install prompt (Chrome, Edge, Android). 'ios': iPhone or iPad Safari, which has no
// prompt, so the notice says where to tap. null: no notice.
export function noticeKind(win: Win, canPrompt: boolean): NoticeKind | null {
  // The PipReader apps load the site from pipreader://app (Apple) and https://appassets.androidplatform.net (Android).
  if (win.location.protocol === 'pipreader:' || win.location.hostname === 'appassets.androidplatform.net') return null;
  if (win.top !== win) return null; // inside a frame: PipReader inside Ghost Chat at ghostchat.tech/reader
  if (win.matchMedia('(display-mode: standalone)').matches || win.navigator.standalone === true) return null; // installed
  if (canPrompt) return 'prompt';
  return iosSafari(win.navigator) ? 'ios' : null;
}

// iPadOS Safari says it is a Mac: only its touch screen tells them apart. An app's own web view has no "Safari/" in its
// name and can't add to the Home Screen.
function iosSafari(nav: Win['navigator']): boolean {
  const ua = nav.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1);
  return ios && /safari\//i.test(ua);
}

// localStorage can be missing or throw (private browsing, blocked site data): then "Not now" lasts until the page closes.
export function storageOf(win: { localStorage: Storage }): Store {
  try {
    return win.localStorage;
  } catch {
    return null;
  }
}

export function snoozed(store: Store, now: number): boolean {
  try {
    const until = Number(store?.getItem(SNOOZE_KEY));
    return until > now && until - now <= SNOOZE_MS; // a date further out came from a wrong clock
  } catch {
    return false;
  }
}

export function snooze(store: Store, now: number): void {
  try {
    store?.setItem(SNOOZE_KEY, String(now + SNOOZE_MS));
  } catch {
    // full or blocked: the notice stays hidden for this visit only
  }
}
