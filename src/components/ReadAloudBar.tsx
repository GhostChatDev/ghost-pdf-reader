import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { readingNote, type ReaderDocument } from '../lib/documents';
import { createReader, detectLanguage, nativeSpeech, pickVoice, RATES, savedRateFrom, sentenceAt, sentencesFrom, type NativeEvent, type Reader } from '../lib/speech';
import './read-aloud.css';

const RATE_KEY = 'pipreader.readRate';
const savedRate = () => { try { return savedRateFrom(localStorage.getItem(RATE_KEY)); } catch { return 1; } };
type SpeechWindow = Window & { __pipSpeech?: (e: NativeEvent) => void };
// How to turn on the device's voice: loaded only when there's no voice or speaking fails.
const VoiceHelp = lazy(() => import('./VoiceHelp'));

// The read-aloud bar: reads from the page you're on, shows the sentence it's reading, and turns the pages as it goes.
// Turning the page yourself starts reading there; "Read from here" on selected text starts at its sentence (`start`).
// Closing the bar stops the voice.
// Settings (lib/settings.ts): followPages off leaves the page where it is; showSentence off hides the words.
export type ReadStart = { page: number; text: string; at: number; n: number };
export default function ReadAloudBar({ document, page, onPage, onClose, followPages = true, showSentence = true, start }: { document: ReaderDocument; page: number; onPage: (page: number) => void; onClose: () => void; followPages?: boolean; showSentence?: boolean; start?: ReadStart | null }) {
  const pdf = document.kind === 'pdf';
  const [from, setFrom] = useState({ page: start?.page ?? (pdf ? page : 1), n: 0, text: start?.text ?? '', at: start?.at ?? -1 });
  const sentences = useMemo(() => sentencesFrom(document.text, from.page), [document.text, from]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [rate, setRate] = useState(savedRate);
  const [problem, setProblem] = useState('');
  const [help, setHelp] = useState<'' | 'watch' | 'open'>('');
  const reader = useRef<Reader | null>(null);
  const rateNow = useRef(rate);
  const shown = useRef(page); // the page this bar turned to last, so its own turns don't restart the reading
  const follow = useRef(followPages);
  follow.current = followPages;

  const started = useRef(start?.n);

  useEffect(() => {
    const first = from.text ? sentenceAt(sentences, from.page, from.text, from.at) : 0;
    setProblem(''); setIndex(first); setFinished(false);
    if (!sentences.length) { setPlaying(false); setProblem('There’s no text to read from this page on.'); return; }
    const w = window as SpeechWindow;
    const native = nativeSpeech(w);
    const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
    // An Android web view has a speechSynthesis that says nothing: without the app's voice, say so instead.
    if (!native && (!synth || /; wv\)/.test(navigator.userAgent))) { setPlaying(false); setProblem('Read aloud isn’t available here yet.'); return; }
    const lang = detectLanguage(document.text);
    const r = createReader({
      sentences, lang, title: document.name, native, synth,
      utterance: (text) => new SpeechSynthesisUtterance(text),
      voice: synth && !native ? pickVoice(synth.getVoices(), lang) : null,
      onEvent: (e) => {
        if (e.type === 'sentence') {
          setIndex(e.index);
          const p = sentences[e.index]?.page;
          if (pdf && p && p !== shown.current && follow.current) { shown.current = p; onPage(p); }
        } else if (e.type === 'playing') setPlaying(e.value);
        else if (e.type === 'done') { setPlaying(false); setFinished(true); }
        else { setPlaying(false); setProblem('Reading stopped. Press play to try again.'); setHelp('open'); }
      },
    });
    reader.current = r;
    // No voice for this language yet (Chrome fills the list late; an English-only device reads a Japanese book in
    // silence): the help waits a moment, then offers the steps if there's still none.
    if (!native && synth && !pickVoice(synth.getVoices(), lang)) setHelp((h) => h || 'watch');
    w.__pipSpeech = (e) => r.handle(e);
    r.start(first, rateNow.current);
    setPlaying(true);
    return () => { r.stop(); if (w.__pipSpeech) delete w.__pipSpeech; reader.current = null; };
  }, [sentences]); // eslint-disable-line react-hooks/exhaustive-deps

  // You turned the page: read from there.
  useEffect(() => {
    if (pdf && page !== shown.current) { shown.current = page; setFrom((f) => ({ page, n: f.n + 1, text: '', at: -1 })); }
  }, [page, pdf]);
  // Read from here, with the bar already open: start again at the chosen sentence.
  useEffect(() => {
    if (!start || start.n === started.current) return;
    started.current = start.n;
    setFrom((f) => ({ page: start.page, n: f.n + 1, text: start.text, at: start.at }));
  }, [start]);

  const toggle = () => {
    const r = reader.current;
    if (!r) return;
    if (playing) { r.pause(); setPlaying(false); }
    else if (finished) { setFinished(false); setFrom((f) => ({ page: pdf ? page : 1, n: f.n + 1, text: '', at: -1 })); } // read again from the page on screen
    else { setProblem(''); r.resume(); setPlaying(true); }
  };
  const changeRate = (value: number) => {
    setRate(value); rateNow.current = value;
    try { localStorage.setItem(RATE_KEY, String(value)); } catch { /* storage off: this speed for now */ }
    reader.current?.setRate(value);
  };
  const now = sentences[index];

  return <section className="read-aloud" aria-label="Read aloud">
    <div className="read-aloud-controls">
      <button className="icon-button" onClick={() => reader.current?.jump(index - 1)} disabled={!reader.current || index <= 0} aria-label="Previous sentence"><SkipBack size={18} /></button>
      <button className="icon-button read-aloud-play" onClick={toggle} disabled={!reader.current} aria-label={playing ? 'Pause reading' : 'Read'}>{playing ? <Pause size={20} /> : <Play size={20} />}</button>
      <button className="icon-button" onClick={() => reader.current?.jump(index + 1)} disabled={!reader.current || index >= sentences.length - 1} aria-label="Next sentence"><SkipForward size={18} /></button>
      <label className="read-aloud-speed"><span className="visually-hidden">Reading speed</span>
        <select value={rate} onChange={(e) => changeRate(Number(e.target.value))}>{RATES.map((r) => <option key={r} value={r}>{r}×</option>)}</select>
      </label>
    </div>
    <p className="read-aloud-now">
      {(!sentences.length && readingNote(document)) || problem || (finished ? 'Finished. Press play to read again.' : now ? <>{pdf && <span className="read-aloud-page">P. {now.page}</span>}{showSentence ? now.text : 'Reading aloud…'}</> : '')}
    </p>
    {/* before the close button, which stays the bar's last child (read-aloud.css, phones) */}
    {help && <Suspense fallback={null}><VoiceHelp lang={detectLanguage(document.text)} open={help === 'open'} onClose={() => setHelp('')} /></Suspense>}
    <button className="icon-button" onClick={onClose} aria-label="Stop reading and close"><X size={18} /></button>
  </section>;
}
