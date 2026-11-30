// Read aloud in the iPhone, iPad and Mac app (docs/READ-ALOUD.md): the app's own voice reads the page's whole queue by
// itself, so it keeps reading with the screen locked or the app in the background, and it tells the page where it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createReader, nativeSpeech } from '../src/lib/speech.ts';

const file = (path) => { const url = new URL(`../${path}`, import.meta.url); return existsSync(url) ? readFileSync(url, 'utf8') : ''; };
const swift = file('apps/apple/Shared/SpeechBridge.swift');
const readerView = file('apps/apple/Shared/ReaderView.swift');
const project = file('apps/apple/project.yml');
const pbxproj = file('apps/apple/PipReader.xcodeproj/project.pbxproj');
const plain = (x) => JSON.parse(JSON.stringify(x)); // objects made inside the vm, compared as plain data

// The script the app adds before the page's scripts, run as JavaScript with a stand-in for WebKit's message handler.
function injected() {
  const script = swift.match(/static let pageScript = """\n([\s\S]*?)\n\s*"""/)?.[1];
  assert.ok(script, 'SpeechBridge.pageScript is missing');
  const posted = [];
  const window = { webkit: { messageHandlers: { speech: { postMessage: (m) => posted.push(m) } } } };
  vm.runInNewContext(script, { window });
  return { window, posted };
}

test('the app gives the page window.PipReaderSpeech, and the page takes it as the app’s voice', () => {
  const { window, posted } = injected();
  const native = nativeSpeech(window);
  assert.ok(native, 'speak, pause, resume and stop are functions');
  const events = [];
  const reader = createReader({ sentences: [{ page: 3, text: 'One.' }, { page: 4, text: 'Two.' }], lang: 'en-US', title: 'Book.pdf', native, synth: null, utterance: () => ({}), onEvent: (e) => events.push(e) });
  reader.start(1, 1.25);
  reader.pause();
  reader.resume();
  reader.setRate(1.5);
  reader.stop();
  const [speak, ...rest] = plain(posted);
  assert.equal(speak.op, 'speak');
  assert.deepEqual(JSON.parse(speak.job), { sentences: ['One.', 'Two.'], pages: [3, 4], lang: 'en-US', rate: 1.25, title: 'Book.pdf', start: 1 });
  assert.deepEqual(rest, [{ op: 'pause' }, { op: 'resume' }, { op: 'rate', value: 1.5 }, { op: 'stop' }]);
  // The app's news about this reading moves the page's bar.
  reader.handle({ id: speak.id, type: 'sentence', index: 0 });
  assert.deepEqual(events.at(-1), { type: 'sentence', index: 0 });
});

test('the script is added before the page’s scripts, main frame only, and the app takes messages only from its own page', () => {
  assert.match(readerView, /WKUserScript\(source: SpeechBridge\.pageScript, injectionTime: \.atDocumentStart, forMainFrameOnly: true\)/);
  assert.match(readerView, /userContentController\.add\(coordinator\.speech, name: "speech"\)/);
  assert.match(swift, /message\.frameInfo\.isMainFrame/);
  assert.match(swift, /securityOrigin\.protocol == WebAssets\.scheme/);
});

test('the app reads with AVSpeechSynthesizer at the page’s speed and tells the page each sentence, pause, play, the end and errors', () => {
  assert.match(swift, /AVSpeechSynthesizer\(\)/);
  assert.match(swift, /didStart utterance: AVSpeechUtterance/);
  assert.match(swift, /AVSpeechUtteranceDefaultSpeechRate \* Float\(rate\)/);
  assert.match(swift, /AVSpeechUtteranceMinimumSpeechRate/);
  assert.match(swift, /AVSpeechUtteranceMaximumSpeechRate/);
  assert.match(swift, /window\.__pipSpeech/);
  for (const type of ['sentence', 'paused', 'resumed', 'done', 'error']) assert.match(swift, new RegExp(`"type": "${type}"`), `${type} event`);
});

test('iPhone and iPad keep reading with the screen locked, with the lock screen’s controls, and the page catches up', () => {
  const ios = project.slice(project.indexOf('PipReader-iOS:'), project.indexOf('PipReader-macOS:'));
  assert.match(ios, /UIBackgroundModes: \[audio\]/);
  assert.match(swift, /setCategory\(\.playback, mode: \.spokenAudio\)/);
  assert.match(swift, /MPNowPlayingInfoCenter/);
  assert.match(swift, /"Page \\\(/);
  for (const command of ['playCommand', 'pauseCommand', 'togglePlayPauseCommand', 'nextTrackCommand', 'previousTrackCommand']) assert.match(swift, new RegExp(`\\.${command}\\b`), command);
  assert.match(swift, /UIApplication\.willEnterForegroundNotification/);
});

test('both apps (iOS and macOS) build SpeechBridge.swift, and the app checks compile it', () => {
  assert.equal(pbxproj.match(/SpeechBridge\.swift in Sources \*\/ = \{isa = PBXBuildFile/g)?.length, 2);
  assert.match(file('apps/apple/tools/check.sh'), /Shared\/SpeechBridge\.swift/);
});
