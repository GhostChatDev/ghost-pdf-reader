import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { deviceOf, VOICE_STEPS, watchVoices } from '../lib/voice-help';
import './voice-help.css';

// Above the read-aloud bar, loaded only when needed (ReadAloudBar: lazy). Two ways in:
// - the device has no voice after a short wait: a small "No sound?" button that opens the steps;
// - speaking failed (`open`): the steps, right away.
// The reader's own device comes first and open; the other three are folded under it.
export default function VoiceHelp({ lang, open, onClose }: { lang: string; open: boolean; onClose: () => void }) {
  const [none, setNone] = useState(false);
  const [shown, setShown] = useState(open);
  useEffect(() => { if (open) setShown(true); }, [open]);
  useEffect(() => {
    const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
    return synth ? watchVoices(synth, (v) => setNone(!v.length), undefined, lang) : undefined;
  }, [lang]);
  if (!shown && !none) return null;
  const mine = deviceOf(navigator.userAgent, navigator.maxTouchPoints);
  let language = '';
  try { language = new Intl.DisplayNames([navigator.language], { type: 'language' }).of(lang.split('-')[0]) ?? ''; } catch { /* old browser */ }
  const devices = [...VOICE_STEPS].sort((a, b) => Number(b.id === mine) - Number(a.id === mine));

  return <div className="voice-help">
    {!shown ? <button className="voice-help-hint" onClick={() => setShown(true)}>No sound? Turn on a voice</button> : <section className="voice-help-panel" aria-label="Turn on a reading voice">
      <header>
        <h2>Turn on a reading voice</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close voice help"><X size={18} /></button>
      </header>
      <p>PipReader reads with your device’s own voice. If you hear nothing, add {language ? `a ${language} voice` : 'a voice'} in your device’s settings, then press play again.</p>
      {devices.map((d) => <details key={d.id} open={d.id === mine}>
        <summary>{d.name}</summary>
        <ol>{d.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </details>)}
    </section>}
  </div>;
}
