// Read aloud uses the device's own voices. The owner (1 Dec 2026): "the voice is on users tts.. if they cant listen to
// it post a tutorial text how to activate device tts". When the device has no voice, or speaking fails, the bar shows
// plain steps for iPhone/iPad, Android, Mac and Windows. The steps load only then (4 GB phones: the first load
// doesn't grow). src/lib/voice-help.ts has the steps and the voice check; src/components/VoiceHelp.tsx shows them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const help = () => import('../src/lib/voice-help.ts');
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
const files = (dir) => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(name) ? [p] : []; });

// A pretend browser voice list. `later` arrives with a voiceschanged event after `ms`.
function fakeSynth(now, later, ms = 0) {
  let voices = now;
  const listeners = new Set();
  const synth = {
    getVoices: () => voices,
    addEventListener: (type, fn) => { if (type === 'voiceschanged') listeners.add(fn); },
    removeEventListener: (type, fn) => listeners.delete(fn),
    listeners,
  };
  if (later) setTimeout(() => { voices = later; for (const fn of [...listeners]) fn(); }, ms);
  return synth;
}
const voice = { name: 'Samantha', lang: 'en-US', localService: true };

test('the steps cover all four platforms, each with the real settings path', async () => {
  const { VOICE_STEPS } = await help();
  const by = Object.fromEntries(VOICE_STEPS.map((p) => [p.id, `${p.name}: ${p.steps.join(' ')}`]));
  assert.deepEqual(Object.keys(by).sort(), ['android', 'apple', 'mac', 'windows']);
  assert.match(by.apple, /iPhone/); assert.match(by.apple, /iPad/); assert.match(by.apple, /Spoken Content/);
  assert.match(by.android, /Text-to-speech/); assert.match(by.android, /Speech Services by Google/);
  assert.match(by.mac, /Spoken Content/); assert.match(by.mac, /Manage Voices/);
  assert.match(by.windows, /Time & language/); assert.match(by.windows, /Add voices/);
});

test('no voices after the wait: the help is needed', async () => {
  const { watchVoices } = await help();
  const synth = fakeSynth([]);
  const started = Date.now();
  const got = await new Promise((done) => watchVoices(synth, done, 80));
  assert.deepEqual(got, []);
  assert.ok(Date.now() - started >= 70, 'it waited for the voices first');
  assert.equal(synth.listeners.size, 0, 'it stops listening');
});

test('voices that arrive late (Chrome) are waited for, so no help is shown', async () => {
  const { watchVoices } = await help();
  const got = await new Promise((done) => watchVoices(fakeSynth([], [voice], 20), done, 1000));
  assert.equal(got.length, 1);
  const calls = [];
  watchVoices(fakeSynth([voice]), (v) => calls.push(v.length), 1000);
  assert.deepEqual(calls, [1], 'voices already there: answered at once');
});

test("the reader's own device is shown first (an iPad says it's a Mac but has touch)", async () => {
  const { deviceOf } = await help();
  assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)', 5), 'apple');
  assert.equal(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5), 'apple');
  assert.equal(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131', 0), 'mac');
  assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-S918B) Chrome/131 Mobile', 5), 'android');
  assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131', 0), 'windows');
});

test('the bar checks for voices at the start and opens the help when speaking fails', () => {
  const bar = read('src/components/ReadAloudBar.tsx');
  assert.match(bar, /getVoices\(\)/, 'no voice at the start: the help watches for one');
  assert.match(bar, /else \{ setPlaying\(false\);[^\n]*setHelp\('open'\)/, 'a speech error opens the help');
});

test('the help is a lazy import: only VoiceHelp.tsx loads the steps, and only the bar loads VoiceHelp, on demand', () => {
  const bar = read('src/components/ReadAloudBar.tsx');
  assert.match(bar, /lazy\(\(\) => import\('\.\/VoiceHelp'\)\)/);
  for (const file of files('src')) {
    const src = readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /^import\s+(?!type\b)[^;]*from\s+'[./]*(components\/)?VoiceHelp'/m, `${file} loads VoiceHelp at startup`);
    if (!file.endsWith('VoiceHelp.tsx')) assert.doesNotMatch(src, /^import\s+(?!type\b)[^;]*from\s+'[./]*lib\/voice-help'/m, `${file} loads the steps at startup`);
  }
});

// Review fix: a device with voices, but none in the book's language (only English voices, a Japanese book), reads it in
// silence. That needs the steps too, and they say which language to add.
test("voices only in another language: the help is needed for this book's language", async () => {
  const { watchVoices } = await help();
  const english = await new Promise((done) => watchVoices(fakeSynth([voice]), done, 80, 'en-GB'));
  assert.equal(english.length, 1, 'an en-US voice can read an en-GB book');
  const synth = fakeSynth([voice]);
  const japanese = await new Promise((done) => watchVoices(synth, done, 80, 'ja-JP'));
  assert.deepEqual(japanese, [], 'no voice can read a Japanese book');
  assert.equal(synth.listeners.size, 0);
  const android = await new Promise((done) => watchVoices(fakeSynth([voice], [voice, { name: 'ja', lang: 'ja_JP' }], 20), done, 1000, 'ja-JP'));
  assert.equal(android.length, 1, "a Japanese voice that arrives late (Android names it ja_JP) is waited for");
});

test("the bar checks for a voice in the document's language and tells the help which one", () => {
  const bar = read('src/components/ReadAloudBar.tsx');
  assert.match(bar, /!pickVoice\(synth\.getVoices\(\), lang\)\) setHelp/, 'no voice for this language: the help watches for one');
  assert.match(bar, /<VoiceHelp [^>]*lang=/);
  assert.match(read('src/components/VoiceHelp.tsx'), /DisplayNames/, 'the steps name the language');
});

// Review fix (3 Dec 2026): the steps said "add a English voice". The language name takes "an" before a vowel sound.
test('the steps name the voice to add with the right "a" or "an"', async () => {
  const { voiceToAdd } = await help();
  assert.equal(voiceToAdd('English'), 'an English voice');
  assert.equal(voiceToAdd('Italian'), 'an Italian voice');
  assert.equal(voiceToAdd('Arabic'), 'an Arabic voice');
  assert.equal(voiceToAdd('Urdu'), 'an Urdu voice');
  assert.equal(voiceToAdd('Japanese'), 'a Japanese voice');
  assert.equal(voiceToAdd('Ukrainian'), 'a Ukrainian voice');
  assert.equal(voiceToAdd(''), 'a voice');
  assert.match(read('src/components/VoiceHelp.tsx'), /voiceToAdd\(language\)/, 'the panel uses it');
});
