import { useEffect, useState } from 'react';
import { Download, X, Share, Plus } from 'lucide-react';

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/** Installable PWA prompt. Captures beforeinstallprompt (Chrome/Edge/Android);
 *  falls back to manual iOS instructions; offers an offline-ready note once installed. */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [mode, setMode] = useState<'idle' | 'install' | 'ios' | 'done'>('idle');

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches
      || (navigator as unknown as { standalone?: boolean }).standalone) {
      setMode('done');
      return;
    }
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallEvent);
      setMode('install');
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    const onInstalled = () => { setDeferred(null); setMode('done'); };
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

  if (mode === 'idle' && !isIOS) return null;
  if (mode === 'done') return null;

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    setDeferred(null);
    setMode(choice.outcome === 'accepted' ? 'done' : 'idle');
  };

  return (
    <div className="install-prompt" role="complementary" aria-label="Install PipReader">
      <img src={`${import.meta.env.BASE_URL}icon.jpg`} alt="" className="install-icon" />
      <div className="install-copy">
        <strong>Install PipReader</strong>
        {mode === 'ios' || (mode === 'idle' && isIOS) ? (
          <div className="install-steps">
            <span><Share size={13} aria-hidden="true" /> Tap <b>Share</b> in Safari</span>
            <span><Plus size={13} aria-hidden="true" /> Choose <b>Add to Home Screen</b></span>
            <span>Tap <b>Add</b> — opens like a native app, offline-ready.</span>
          </div>
        ) : (
          <p>Read, annotate, and open your library offline. Files stay on this device.</p>
        )}
      </div>
      {mode === 'install' && (
        <div className="install-actions">
          <button type="button" className="button pdf-button install-btn" onClick={() => void install()}>
            <Download size={15} aria-hidden="true" /> Install
          </button>
        </div>
      )}
      <button type="button" className="icon-button" aria-label="Dismiss install prompt" onClick={() => setMode('done')}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
