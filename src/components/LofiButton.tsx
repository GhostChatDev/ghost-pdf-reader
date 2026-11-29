import { useEffect, useRef, useState } from 'react';
import { Headphones, Pause, Play, X } from 'lucide-react';
import { LofiPlayer } from '../lib/lofi';
import type { LofiMood } from '../lib/lofi';

const VOLUME_KEY = 'pipreader.lofi.volume';
const MOOD_KEY = 'pipreader.lofi.mood';

function readNumber(key: string, fallback: number) {
  try { const value = Number(localStorage.getItem(key)); return Number.isFinite(value) && localStorage.getItem(key) !== null ? value : fallback; } catch { return fallback; }
}
function readMood(): LofiMood {
  try { const value = localStorage.getItem(MOOD_KEY); return value === 'rain' || value === 'night' ? value : 'calm'; } catch { return 'calm'; }
}

/** Focus music: generated lofi that only starts when the person presses Play. */
export default function LofiButton() {
  const player = useRef<LofiPlayer | null>(null);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(() => readNumber(VOLUME_KEY, 0.5));
  const [mood, setMood] = useState<LofiMood>(readMood);
  const [error, setError] = useState('');
  const supported = LofiPlayer.supported();

  useEffect(() => () => player.current?.stop(), []);
  useEffect(() => { try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch { /* storage unavailable */ } player.current?.setVolume(volume); }, [volume]);
  useEffect(() => { try { localStorage.setItem(MOOD_KEY, mood); } catch { /* storage unavailable */ } player.current?.setMood(mood); }, [mood]);

  async function toggle() {
    setError('');
    if (!supported) { setError('This browser cannot play generated audio.'); return; }
    if (!player.current) { player.current = new LofiPlayer(); player.current.setVolume(volume); player.current.setMood(mood); }
    if (player.current.playing) { player.current.stop(); setPlaying(false); return; }
    try { await player.current.start(); setPlaying(true); } catch { setError('The music could not start. Check that the tab is allowed to play sound.'); setPlaying(false); }
  }

  return <div className="lofi-wrap">
    <button className={`button quiet lofi-button ${playing ? 'is-playing' : ''}`} aria-expanded={open} aria-label={playing ? 'Focus music playing, open music controls' : 'Open focus music'} onClick={() => setOpen(!open)}>
      <Headphones size={18} /><span>{playing ? 'Playing' : 'Lofi'}</span>
    </button>
    {open && <div className="lofi-panel" role="dialog" aria-label="Focus music">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Lofi for focus</h2>
        <button className="icon-button" aria-label="Close music controls" onClick={() => setOpen(false)}><X size={18} /></button>
      </div>
      <p>Soft beats made live in this browser. Nothing is downloaded or sent anywhere.</p>
      <button className="button aqua" onClick={() => void toggle()} aria-pressed={playing}>
        {playing ? <><Pause size={18} />Pause music</> : <><Play size={18} />Play music</>}
      </button>
      <label>Mood
        <select value={mood} onChange={(event) => setMood(event.target.value as LofiMood)}>
          <option value="calm">Calm study</option>
          <option value="rain">Rainy window</option>
          <option value="night">Late night</option>
        </select>
      </label>
      <label>Volume <span className="lofi-status">{Math.round(volume * 100)}%</span>
        <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(event) => setVolume(Number(event.target.value))} />
      </label>
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>;
}
