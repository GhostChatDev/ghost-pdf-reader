// Read aloud (src/lib/speech.ts): the document's sentences from the page you're on, in its own language, read by the
// browser's voice, or, inside the PipReader apps, by the app's own voice, which gets the whole queue at once so it
// keeps reading with the screen locked (the page's scripts are paused then). docs/READ-ALOUD.md has the app contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createReader, detectLanguage, nativeSpeech, sentencesFrom, speechChunks } from '../src/lib/speech.ts';

const doc = 'Page 1\nHello there. How are you today?\n\nPage 2\nThe second page.\n\nPage 3\n \n\nPage 4\nLast words here!\n\n';

test('sentences start at the page you are on, each knows its page, and empty pages are skipped', () => {
  assert.deepEqual(sentencesFrom(doc, 1), [
    { page: 1, text: 'Hello there.' },
    { page: 1, text: 'How are you today?' },
    { page: 2, text: 'The second page.' },
    { page: 4, text: 'Last words here!' },
  ]);
  assert.deepEqual(sentencesFrom(doc, 2).map((s) => s.page), [2, 4]);
});

test('a text file without page markers is one page; long sentences are cut to short pieces', () => {
  assert.deepEqual(sentencesFrom('Just one line. And another.'), [{ page: 1, text: 'Just one line.' }, { page: 1, text: 'And another.' }]);
  const long = `${'word '.repeat(120)}end.`;
  for (const piece of speechChunks(long)) assert.ok(piece.length <= 220, `${piece.length} characters`);
});

test('a huge book is queued up to a limit, so a 4 GB phone never holds it all at once', () => {
  const book = Array.from({ length: 2000 }, (_, i) => `Page ${i + 1}\n${'A short sentence here. '.repeat(20)}\n\n`).join('');
  const queued = sentencesFrom(book, 1, 50_000);
  const chars = queued.reduce((n, s) => n + s.text.length, 0);
  assert.ok(chars <= 50_000 && chars > 45_000, `${chars} characters queued`);
});

test('the voice follows the document language', () => {
  assert.equal(detectLanguage('El libro de la casa es para los niños y las niñas que están en la escuela.'), 'es-ES');
  assert.equal(detectLanguage('مرحبا بكم في القارئ، هذا كتاب جميل جدا'), 'ar-SA');
  assert.equal(detectLanguage('Ang mga bata ay nasa paaralan at ang guro ay hindi pa dumating sa silid.'), 'fil-PH');
  assert.equal(detectLanguage('The reader opens the book and it is good for you.'), 'en-US');
});

// A pretend browser voice: records what it was asked to say; the test ends each sentence by hand.
function fakeSynth() {
  const said = [];
  return {
    said,
    cancels: 0,
    speak(u) { said.push(u); },
    cancel() { this.cancels += 1; },
  };
}
const utterance = (text) => ({ text, rate: 1, lang: '', voice: null, onstart: null, onend: null, onerror: null });
const sentences = sentencesFrom(doc, 1);

test('the browser voice reads one sentence after another, then says it is done', () => {
  const synth = fakeSynth(); const events = [];
  const r = createReader({ sentences, lang: 'en-US', title: 'Book', native: null, synth, utterance, onEvent: (e) => events.push(e) });
  r.start(0, 1.25);
  assert.equal(synth.said[0].text, 'Hello there.');
  assert.equal(synth.said[0].rate, 1.25);
  assert.equal(synth.said[0].lang, 'en-US');
  for (let i = 0; i < sentences.length; i += 1) synth.said[i].onend();
  assert.deepEqual(synth.said.map((u) => u.text), sentences.map((s) => s.text));
  assert.deepEqual(events.filter((e) => e.type === 'sentence').map((e) => e.index), [0, 1, 2, 3]);
  assert.deepEqual(events.at(-1), { type: 'done' });
});

test('pause stops after the sentence; play goes on from the same sentence; an old sentence ending never moves on', () => {
  const synth = fakeSynth(); const events = [];
  const r = createReader({ sentences, lang: 'en-US', title: 'Book', native: null, synth, utterance, onEvent: (e) => events.push(e) });
  r.start(0, 1);
  synth.said[0].onend();
  r.pause();
  synth.said[1].onend(); // the cancelled sentence still reports its end
  assert.equal(synth.said.length, 2, 'nothing new after pause');
  r.resume();
  assert.equal(synth.said[2].text, 'How are you today?');
  r.setRate(2);
  assert.equal(synth.said[3].text, 'How are you today?', 'a new speed starts the sentence again');
  assert.equal(synth.said[3].rate, 2);
  r.jump(3);
  assert.equal(synth.said.at(-1).text, 'Last words here!');
  r.stop();
  synth.said.at(-1).onend();
  assert.notDeepEqual(events.at(-1), { type: 'done' }, 'stop is not the end of the book');
});

// A pretend app voice (the iPhone, iPad, Mac or Android app), as the page sees it.
function fakeNative() {
  const calls = [];
  return { calls, speak: (id, job) => calls.push(['speak', id, JSON.parse(job)]), pause: () => calls.push(['pause']), resume: () => calls.push(['resume']), stop: () => calls.push(['stop']), rate: (v) => calls.push(['rate', v]) };
}

test('inside the apps, the app gets the whole queue at once, and the page follows what the app reports', () => {
  const native = fakeNative(); const synth = fakeSynth(); const events = [];
  const r = createReader({ sentences, lang: 'en-US', title: 'Book', native, synth, utterance, onEvent: (e) => events.push(e) });
  r.start(1, 1.5);
  const [kind, id, job] = native.calls[0];
  assert.equal(kind, 'speak');
  assert.deepEqual(job, { sentences: sentences.map((s) => s.text), pages: [1, 1, 2, 4], lang: 'en-US', rate: 1.5, title: 'Book', start: 1 });
  assert.equal(synth.said.length, 0, 'the browser voice stays quiet');
  r.handle({ id, type: 'sentence', index: 3 });
  r.handle({ id: 'an-older-reading', type: 'sentence', index: 0 });
  r.handle({ id, type: 'paused' }); // pressed pause on the lock screen
  r.handle({ id, type: 'done' });
  assert.deepEqual(events.slice(1), [{ type: 'sentence', index: 3 }, { type: 'playing', value: false }, { type: 'done' }]);
  r.pause(); r.resume(); r.setRate(2); r.stop();
  assert.deepEqual(native.calls.slice(1), [['pause'], ['resume'], ['rate', 2], ['stop']]);
});

test('only a complete app voice counts', () => {
  assert.equal(nativeSpeech({}), null);
  assert.equal(nativeSpeech({ PipReaderSpeech: { speak() {} } }), null);
  assert.ok(nativeSpeech({ PipReaderSpeech: { speak() {}, pause() {}, resume() {}, stop() {} } }));
});

test('the reader has a Read aloud button that opens the bar, and closing the bar stops the voice', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /Read aloud/);
  assert.match(app, /<ReadAloudBar /);
  const bar = readFileSync('src/components/ReadAloudBar.tsx', 'utf8');
  assert.match(bar, /return \(\) => \{ r\.stop\(\);/, 'closing the bar (or a new reading) stops the voice');
  assert.match(bar, /__pipSpeech/);
});
