import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Headphones, Pause, Play, X } from 'lucide-react';
import { LOFI_MOODS, LofiPlayer, saveMood, savedMood } from '../lib/lofi';
import type { LofiMood } from '../lib/lofi';

const VOLUME_KEY = 'pipreader.lofi.volume';
const MOODS = Object.keys(LOFI_MOODS) as LofiMood[];

function readNumber(key: string, fallback: number) {
  try { const value = Number(localStorage.getItem(key)); return Number.isFinite(value) && localStorage.getItem(key) !== null ? value : fallback; } catch { return fallback; }
}

/** Focus music: generated lofi that only starts when the person presses Play. */
export default function LofiButton() {
  const player = useRef<LofiPlayer | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>();
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(() => readNumber(VOLUME_KEY, 0.5));
  const [mood, setMood] = useState<LofiMood>(() => savedMood());
  const [error, setError] = useState('');
  const supported = LofiPlayer.supported();

  useEffect(() => () => player.current?.stop(), []);
  useEffect(() => { try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch { /* storage unavailable */ } player.current?.setVolume(volume); }, [volume]);
  useEffect(() => { saveMood(mood); player.current?.setMood(mood); }, [mood]);
  // On a wider screen the panel opens from its button, moved up or in just enough to stay whole on the screen
  // (the button sits low in the library). Phones keep their sheet at the bottom (theme.css).
  useLayoutEffect(() => {
    if (!open) return undefined;
    const fit = () => {
      const box = panel.current?.getBoundingClientRect();
      const from = wrap.current?.getBoundingClientRect();
      if (!box || !from || window.matchMedia('(max-width: 680px)').matches) { setPlace(undefined); return; }
      setPlace({
        position: 'fixed', right: 'auto', bottom: 'auto',
        left: Math.max(12, Math.min(from.left, window.innerWidth - box.width - 12)),
        top: Math.max(12, Math.min(from.bottom + 8, window.innerHeight - box.height - 12)),
      });
    };
    fit();
    const grows = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit); // fonts, an error line
    if (panel.current) grows?.observe(panel.current);
    window.addEventListener('resize', fit);
    return () => { grows?.disconnect(); window.removeEventListener('resize', fit); };
  }, [open]);

  async function toggle() {
    setError('');
    if (!supported) { setError('This browser cannot play generated audio.'); return; }
    if (!player.current) { player.current = new LofiPlayer(); player.current.setVolume(volume); player.current.setMood(mood); }
    if (player.current.playing) { player.current.stop(); setPlaying(false); return; }
    try { await player.current.start(); setPlaying(true); } catch { setError('The music could not start. Check that the tab is allowed to play sound.'); setPlaying(false); }
  }

  return <div className="lofi-wrap" ref={wrap}>
    <button className={`button quiet lofi-button ${playing ? 'is-playing' : ''}`} aria-expanded={open} aria-label={playing ? 'Focus music playing, open music controls' : 'Open focus music'} onClick={() => setOpen(!open)}>
      <Headphones size={18} /><span>{playing ? 'Playing' : 'Lofi'}</span>
    </button>
    {open && <div className="lofi-panel" role="dialog" aria-label="Focus music" ref={panel} style={place}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Lofi for focus</h2>
        <button className="icon-button" aria-label="Close music controls" onClick={() => setOpen(false)}><X size={18} /></button>
      </div>
      <p>Soft beats made live in this browser. Nothing is downloaded or sent anywhere.</p>
      <button className="button aqua" onClick={() => void toggle()} aria-pressed={playing}>
        {playing ? <><Pause size={18} />Pause music</> : <><Play size={18} />Play music</>}
      </button>
      <fieldset className="lofi-moods" role="radiogroup" aria-label="Mood">
        <legend>Mood</legend>
        {MOODS.map((id) => <label key={id} className={`lofi-mood ${id === mood ? 'is-picked' : ''}`}>
          <input type="radio" name="lofi-mood" value={id} checked={id === mood} onChange={() => setMood(id)} />
          <span><strong>{LOFI_MOODS[id].label}</strong> <small>{LOFI_MOODS[id].description}</small></span>
        </label>)}
      </fieldset>
      <label>Volume <span className="lofi-status">{Math.round(volume * 100)}%</span>
        <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(event) => setVolume(Number(event.target.value))} />
      </label>
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>;
}
