// Read aloud: the document's sentences from the page you're on, in its own language.
// - In a browser, the browser's voice reads one sentence after another.
// - Inside the PipReader apps (iPhone, iPad, Mac, Android), the app's own voice gets the whole queue at once, so it keeps
//   reading with the screen locked or the app in the background, when the page's scripts are paused. The app tells the
//   page where it is (window.__pipSpeech), so the bar and the page follow. The contract is in docs/READ-ALOUD.md.
// No runtime imports: the tests load this file directly.

export type Sentence = { page: number; text: string };
export const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;
// The speed saved on this device (localStorage), used again only when it is still one of RATES; otherwise 1x.
export const savedRateFrom = (stored: string | null): number => { const r = Number(stored); return stored && (RATES as readonly number[]).includes(r) ? r : 1; };
// About 4 hours of reading. A whole book never sits in a phone's memory twice; the next part is queued when it ends.
export const MAX_QUEUED_CHARS = 200_000;

// PDF text has a "Page N" line before each page (lib/documents.ts); any other text is one page.
export function pagesOf(text: string): Sentence[] {
  const marks = [...text.matchAll(/(?:^|\n)Page (\d+)\n/g)];
  if (!marks.length) return [{ page: 1, text }];
  return marks.map((m, i) => ({ page: Number(m[1]), text: text.slice((m.index ?? 0) + m[0].length, marks[i + 1]?.index ?? text.length) }));
}

// One sentence per piece (a "3.5" is not an end), and a sentence longer than `max` is cut at a space: some browsers
// stop reading a long text after about 15 seconds.
export function speechChunks(text: string, max = 220): string[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  const out: string[] = [];
  for (const raw of flat.match(/.+?(?:[.!?]+(?=\s|$)|[。！？]+|$)/g) ?? []) {
    let s = raw.trim();
    while (s.length > max) {
      const cut = s.lastIndexOf(' ', max);
      const at = cut > max / 2 ? cut : max;
      out.push(s.slice(0, at).trim());
      s = s.slice(at).trim();
    }
    if (s) out.push(s);
  }
  return out;
}

export function sentencesFrom(text: string, fromPage = 1, maxChars = MAX_QUEUED_CHARS): Sentence[] {
  const out: Sentence[] = [];
  let chars = 0;
  for (const p of pagesOf(text)) {
    if (p.page < fromPage) continue;
    for (const piece of speechChunks(p.text)) {
      if (chars + piece.length > maxChars) return out;
      out.push({ page: p.page, text: piece });
      chars += piece.length;
    }
  }
  return out;
}

// "Read from here": the sentence on `page` that holds the start of the selected text. Spaces and line breaks are left
// out on both sides (a selection over two lines of a PDF has a line break, or no space at all, where the text has one).
// `at`: where on the page the selection starts (letters before it, spaces left out), so a word that is also in an
// earlier sentence is not taken for that one; used only when the words are there. Not found: the page's first sentence.
export function sentenceAt(sentences: Sentence[], page: number, selection: string, at = -1): number {
  const first = sentences.findIndex((s) => s.page === page);
  const bare = (t: string) => t.replace(/\s+/g, '').toLocaleLowerCase();
  const want = bare(selection).slice(0, 40);
  if (first < 0 || !want) return Math.max(0, first);
  const ends: number[] = [];
  let joined = '';
  for (let i = first; i < sentences.length && sentences[i].page === page; i++) { joined += bare(sentences[i].text); ends.push(joined.length); }
  const hit = at >= 0 && joined.startsWith(want, at) ? at : joined.indexOf(want);
  return hit < 0 ? first : first + ends.findIndex((end) => hit < end);
}

// The document's language (as Ghost Chat's read aloud does it): its script, or common words for Latin and Cyrillic.
const SCRIPTS: [RegExp, string][] = [
  [/[぀-ヿ]/, 'ja-JP'], [/[가-힯ᄀ-ᇿ]/, 'ko-KR'], [/[一-鿿]/, 'zh-CN'], [/[฀-๿]/, 'th-TH'], [/[֐-׿]/, 'he-IL'],
  [/[؀-ۿ]/, 'ar-SA'], [/[ऀ-ॿ]/, 'hi-IN'], [/[ঀ-৿]/, 'bn-IN'], [/[஀-௿]/, 'ta-IN'], [/[Ͱ-Ͽ]/, 'el-GR'],
];
const WORDS: Record<string, string[]> = {
  'en-US': ['the', 'and', 'is', 'you', 'that', 'to', 'of', 'it', 'for', 'with', 'this', 'are'],
  'es-ES': ['el', 'la', 'de', 'que', 'y', 'en', 'los', 'es', 'por', 'para', 'una', 'con', 'las'],
  'fr-FR': ['le', 'la', 'les', 'de', 'et', 'est', 'que', 'une', 'pour', 'dans', 'vous', 'pas', 'des'],
  'de-DE': ['der', 'die', 'und', 'das', 'ist', 'nicht', 'ein', 'zu', 'mit', 'sie', 'ich', 'auf', 'den'],
  'it-IT': ['il', 'di', 'che', 'e', 'la', 'per', 'un', 'non', 'sono', 'una', 'con', 'gli', 'della'],
  'pt-BR': ['o', 'de', 'que', 'e', 'do', 'da', 'em', 'um', 'para', 'não', 'uma', 'os', 'você'],
  'id-ID': ['yang', 'dan', 'di', 'ini', 'itu', 'dengan', 'untuk', 'tidak', 'dari', 'ada', 'saya', 'anda'],
  'fil-PH': ['ang', 'ng', 'sa', 'na', 'at', 'mga', 'ay', 'ko', 'mo', 'hindi', 'ito', 'po', 'ka'],
  'ru-RU': ['и', 'в', 'не', 'на', 'что', 'я', 'с', 'это', 'как', 'по', 'но', 'вы'],
};

export function detectLanguage(text: string, fallback = 'en-US'): string {
  const sample = text.slice(0, 3_000);
  for (const [re, lang] of SCRIPTS) if ((sample.match(new RegExp(re.source, 'g'))?.length ?? 0) >= 3) return lang;
  const words = sample.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  let best = fallback;
  let bestScore = 0;
  for (const [lang, list] of Object.entries(WORDS)) {
    const score = list.reduce((n, w) => n + (counts.get(w) ?? 0), 0);
    if (score > bestScore) { best = lang; bestScore = score; }
  }
  return words.length && bestScore >= Math.min(3, Math.ceil(words.length / 20)) ? best : fallback;
}

// The best voice the browser has for a language: same language and region first, natural-sounding ones first.
export function pickVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  const want = lang.toLowerCase();
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
  const quality = (v: SpeechSynthesisVoice) => (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  const exact = voices.filter((v) => norm(v) === want);
  const same = exact.length ? exact : voices.filter((v) => norm(v).split('-')[0] === want.split('-')[0]);
  return same.length ? [...same].sort((a, b) => quality(b) - quality(a))[0] : null;
}

// The apps' voice, as the page sees it (docs/READ-ALOUD.md). `speak` takes a JSON job: { sentences, pages, lang, rate,
// title, start }. The app answers through window.__pipSpeech({ id, type: 'sentence', index } | { id, type: 'paused' |
// 'resumed' | 'done' } | { id, type: 'error', message }).
export type NativeSpeech = { speak(id: string, job: string): void; pause(): void; resume(): void; stop(): void; rate?(value: number): void };
export type NativeEvent = { id: string; type: string; index?: number; message?: string };
export function nativeSpeech(w: unknown): NativeSpeech | null {
  const b = (w as { PipReaderSpeech?: Partial<NativeSpeech> } | null)?.PipReaderSpeech;
  return b && ['speak', 'pause', 'resume', 'stop'].every((k) => typeof b[k as keyof NativeSpeech] === 'function') ? (b as NativeSpeech) : null;
}

export type ReaderEvent = { type: 'sentence'; index: number } | { type: 'playing'; value: boolean } | { type: 'done' } | { type: 'error'; message: string };
// The browser's SpeechSynthesisUtterance fits this (its handlers take an event this file doesn't need).
type Handler = ((this: never, ev: never) => unknown) | null;
export type Utterance = { text: string; rate: number; lang: string; voice: SpeechSynthesisVoice | null; onend: Handler; onerror: Handler };
export type Reader = { start(index: number, rate: number): void; pause(): void; resume(): void; stop(): void; setRate(rate: number): void; jump(index: number): void; handle(e: NativeEvent): void };

let readings = 0;
export function createReader<U extends Utterance>(o: {
  sentences: Sentence[]; lang: string; title: string; native: NativeSpeech | null; synth: { speak(u: U): void; cancel(): void } | null;
  utterance: (text: string) => U; voice?: SpeechSynthesisVoice | null; onEvent: (e: ReaderEvent) => void;
}): Reader {
  const { sentences, lang, native, synth, onEvent } = o;
  const last = sentences.length - 1;
  const clamp = (i: number) => Math.max(0, Math.min(last, i));
  let index = 0;
  let rate = 1;
  let playing = false;
  let id = '';
  let token = 0; // the browser voice: an older sentence's end (after pause, stop or a jump) never moves on

  const say = (i: number) => {
    const mine = ++token;
    index = i;
    if (i > last) { playing = false; onEvent({ type: 'done' }); return; }
    onEvent({ type: 'sentence', index: i });
    const spoken = o.utterance(sentences[i].text);
    const u: Utterance = spoken;
    u.rate = rate;
    u.lang = lang;
    if (o.voice) u.voice = o.voice;
    u.onend = () => { if (mine === token && playing) say(i + 1); };
    u.onerror = (e: { error?: string }) => {
      if (mine !== token || e.error === 'interrupted' || e.error === 'canceled') return;
      playing = false;
      onEvent({ type: 'error', message: e.error || 'speech' });
    };
    synth?.speak(spoken);
  };
  const speakNative = (i: number) => {
    id = `pip${++readings}`;
    index = i;
    native!.speak(id, JSON.stringify({ sentences: sentences.map((s) => s.text), pages: sentences.map((s) => s.page), lang, rate, title: o.title, start: i }));
    onEvent({ type: 'sentence', index: i });
  };
  const restart = (i: number) => {
    playing = true;
    if (native) return speakNative(i);
    synth?.cancel();
    say(i);
  };

  return {
    start: (i, r) => { rate = r; restart(clamp(i)); },
    pause: () => { playing = false; if (native) native.pause(); else { token += 1; synth?.cancel(); } },
    resume: () => { if (native) { playing = true; native.resume(); } else restart(index); },
    stop: () => { playing = false; token += 1; if (native) native.stop(); else synth?.cancel(); },
    setRate: (r) => {
      rate = r;
      if (native?.rate) native.rate(r);
      else if (playing) restart(index);
    },
    jump: (i) => {
      if (playing) restart(clamp(i));
      else { index = clamp(i); onEvent({ type: 'sentence', index }); }
    },
    handle: (e) => {
      if (!native || e.id !== id) return; // an older reading's news
      if (e.type === 'sentence' && typeof e.index === 'number') { index = e.index; onEvent({ type: 'sentence', index }); }
      else if (e.type === 'paused' || e.type === 'resumed') { playing = e.type === 'resumed'; onEvent({ type: 'playing', value: playing }); }
      else if (e.type === 'done') { playing = false; onEvent({ type: 'done' }); }
      else if (e.type === 'error') { playing = false; onEvent({ type: 'error', message: e.message || 'speech' }); }
    },
  };
}
