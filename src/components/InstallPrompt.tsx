import { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';
import { NOTICE_DELAY_MS, noticeKind, snooze, snoozed, storageOf, type NoticeKind } from '../lib/install-notice';

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

// The browser offers its install prompt once per page load, often before React has drawn anything, and InstallPrompt is
// on two screens (the welcome screen and the library). So the prompt is saved here, for the whole page, when this file
// loads: going from the welcome screen to the library no longer loses it.
let saved: InstallEvent | null = null;
let closedThisVisit = false; // "Not now" when storage is blocked: hidden until the page closes
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    saved = event as InstallEvent;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    saved = null;
    changed();
  });
}

/** "Install PipReader" at the bottom, for people in a normal browser tab (src/lib/install-notice.ts says who).
 *  Chrome, Edge and Android: an Install button that opens the browser's own dialog. iPhone and iPad Safari: where to tap.
 *  It appears after the page settles; "Not now" keeps it away for 14 days. */
export function InstallPrompt() {
  const [settled, setSettled] = useState(() => performance.now() >= NOTICE_DELAY_MS);
  const [closed, setClosed] = useState(closedThisVisit);
  const [kind, setKind] = useState<NoticeKind | null>(null);

  useEffect(() => {
    if (settled) return;
    const timer = window.setTimeout(() => setSettled(true), NOTICE_DELAY_MS - performance.now());
    return () => window.clearTimeout(timer);
  }, [settled]);

  useEffect(() => {
    if (!settled || closed || snoozed(storageOf(window), Date.now())) return;
    const update = () => setKind(noticeKind(window, saved !== null));
    update();
    listeners.add(update);
    return () => { listeners.delete(update); };
  }, [settled, closed]);

  if (!settled || closed || !kind) return null;

  const notNow = () => {
    closedThisVisit = true;
    snooze(storageOf(window), Date.now());
    setClosed(true);
  };
  const install = async () => {
    const event = saved;
    saved = null; // the browser's prompt works once
    changed();
    if (!event) return;
    await event.prompt().catch(() => {});
    const choice = await event.userChoice.catch(() => null);
    if (choice?.outcome !== 'accepted') snooze(storageOf(window), Date.now()); // a "Cancel" there is a "Not now" too
  };

  return (
    <section className="install-prompt" aria-label="Install PipReader" onKeyDown={(event) => { if (event.key === 'Escape') notNow(); }}>
      <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="install-icon" />
      <p className="install-copy">
        {kind === 'prompt'
          ? <><strong>Install PipReader</strong> — opens full screen and works offline</>
          : <>Install: tap <b>Share</b> <Share size={15} className="install-share" aria-hidden="true" />, then <b>Add to Home Screen</b></>}
      </p>
      <div className="install-actions">
        <button type="button" className="button install-later" onClick={notNow}>Not now</button>
        {kind === 'prompt' && (
          <button type="button" className="button install-btn" onClick={() => void install()}>
            <Download size={15} aria-hidden="true" /> Install
          </button>
        )}
      </div>
    </section>
  );
}
