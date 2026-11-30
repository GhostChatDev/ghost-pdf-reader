// Read aloud in the Android app (docs/READ-ALOUD.md): the phone's own voice reads the page's whole queue in a
// foreground service, so it keeps reading with the screen locked or the app in the background, with a media
// notification to pause, play and stop, and it tells the page where it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const file = (path) => { const url = new URL(`../${path}`, import.meta.url); return existsSync(url) ? readFileSync(url, 'utf8') : ''; };
const src = 'apps/android/app/src/main/java/tech/ghostchat/pipreader';
const bridge = file(`${src}/SpeechBridge.kt`);
const service = file(`${src}/ReadAloudService.kt`);
const job = file(`${src}/SpeechJob.kt`);
const activity = file(`${src}/MainActivity.kt`);
const manifest = file('apps/android/app/src/main/AndroidManifest.xml');

test('the app gives the page window.PipReaderSpeech with speak, pause, resume, stop and rate', () => {
  assert.match(activity, /addJavascriptInterface\(SpeechBridge\(this\), "PipReaderSpeech"\)/);
  for (const method of [/fun speak\(id: String, job: String\)/, /fun pause\(\)/, /fun resume\(\)/, /fun stop\(\)/, /fun rate\(value: Double\)/]) {
    assert.match(bridge, new RegExp(`@JavascriptInterface\\s+${method.source}`), method.source);
  }
  // A call counts only while the web view shows PipReader's own page.
  assert.match(bridge, /showsOwnPage\(\)/);
  assert.match(file('apps/android/app/proguard-rules.pro'), /tech\.ghostchat\.pipreader\.SpeechBridge/);
});

test('a foreground service reads with TextToSpeech at the page’s speed and tells the page each sentence, pause, play, the end and errors', () => {
  assert.match(service, /class ReadAloudService : Service\(\)/);
  assert.match(service, /TextToSpeech\(/);
  assert.match(service, /UtteranceProgressListener/);
  assert.match(service, /setSpeechRate\(/);
  assert.match(job, /window\.__pipSpeech/);
  for (const type of ['sentence', 'paused', 'resumed', 'done', 'error']) assert.match(service, new RegExp(`"${type}"`), `${type} event`);
  // Back in front, the page hears where the reading is.
  assert.match(activity, /override fun onResume\(\)[\s\S]*?ReadAloudService\.catchUp\(\)/);
});

test('the manifest lets it keep reading in the background, with a media notification and the phone’s voice', () => {
  for (const permission of ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'POST_NOTIFICATIONS']) {
    assert.match(manifest, new RegExp(`android:name="android\\.permission\\.${permission}"`), permission);
  }
  assert.match(manifest, /<service[^>]*android:name="\.ReadAloudService"[^>]*android:foregroundServiceType="mediaPlayback"/);
  // Android 11+: an app sees the phone's text-to-speech engine only if it says so.
  assert.match(manifest, /<action android:name="android\.intent\.action\.TTS_SERVICE" \/>/);
  assert.match(service, /Notification\.MediaStyle\(\)/);
  assert.match(service, /MediaSession\(/);
  // Android 13+: asked when reading starts.
  assert.match(activity, /Manifest\.permission\.POST_NOTIFICATIONS/);
});
