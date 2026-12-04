import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

// Shown only while the browser reports no connection. Reading still works; Ask Pip needs the internet.
export default function OfflineNotice() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  if (online) return null;
  return (
    <div className="offline-notice" role="status">
      <WifiOff size={18} aria-hidden="true" />
      <span>You're offline. Files on this device still open; Ask Pip needs the internet.</span>
    </div>
  );
}
