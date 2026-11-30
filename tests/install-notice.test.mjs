// The "install PipReader" notice (src/components/InstallPrompt.tsx, rules in src/lib/install-notice.ts): it shows only
// in a normal browser tab: never in the installed app, never inside a frame (PipReader inside Ghost Chat at
// ghostchat.tech/reader), never inside the PipReader apps (pipreader://app on Apple, appassets.androidplatform.net on
// Android). "Not now" keeps it away for 14 days. tests/browser/install-notice.mjs checks it in a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOTICE_DELAY_MS, SNOOZE_KEY, noticeKind, snooze, snoozed, storageOf } from '../src/lib/install-notice.ts';

const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
// iPadOS Safari says it is a Mac; only the touch screen gives it away.
const IPAD_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
// The PipReader iPhone app's web view (no "Safari/" in its name).
const IPHONE_WEBVIEW = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const FIREFOX_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const SITE = { protocol: 'https:', hostname: 'pipreader.vercel.app' };

function fakeWindow(o = {}) {
  const win = {
    matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' && o.displayStandalone === true }),
    navigator: { userAgent: o.ua ?? CHROME_ANDROID, maxTouchPoints: o.touch ?? 0, standalone: o.standalone },
    location: o.location ?? SITE,
  };
  win.top = o.framed ? {} : win;
  return win;
}

test('Chrome, Edge and Android in a normal tab with the install prompt saved: the Install notice', () => {
  assert.equal(noticeKind(fakeWindow(), true), 'prompt');
});

test('iPhone and iPad Safari (no install prompt there): the Share, then Add to Home Screen notice', () => {
  assert.equal(noticeKind(fakeWindow({ ua: IPHONE_SAFARI, touch: 5 }), false), 'ios');
  assert.equal(noticeKind(fakeWindow({ ua: IPAD_SAFARI, touch: 5 }), false), 'ios');
});

test('no notice where installing is not possible: a desktop browser without the prompt, Safari on a Mac, a web view', () => {
  assert.equal(noticeKind(fakeWindow({ ua: FIREFOX_DESKTOP }), false), null);
  assert.equal(noticeKind(fakeWindow({ ua: IPAD_SAFARI, touch: 0 }), false), null);
  assert.equal(noticeKind(fakeWindow({ ua: IPHONE_WEBVIEW, touch: 5 }), false), null);
  assert.equal(noticeKind(fakeWindow(), false), null, 'Chrome before (or without) its prompt');
});

test('no notice in the installed app (display-mode standalone, or navigator.standalone on iPhone)', () => {
  assert.equal(noticeKind(fakeWindow({ displayStandalone: true }), true), null);
  assert.equal(noticeKind(fakeWindow({ ua: IPHONE_SAFARI, touch: 5, standalone: true }), false), null);
});

test('no notice inside a frame (PipReader inside Ghost Chat at ghostchat.tech/reader)', () => {
  assert.equal(noticeKind(fakeWindow({ framed: true }), true), null);
  assert.equal(noticeKind(fakeWindow({ ua: IPHONE_SAFARI, touch: 5, framed: true }), false), null);
});

test('no notice inside the PipReader apps: pipreader://app (iPhone, iPad, Mac) and appassets.androidplatform.net (Android)', () => {
  const apple = { protocol: 'pipreader:', hostname: 'app' };
  const android = { protocol: 'https:', hostname: 'appassets.androidplatform.net' };
  assert.equal(noticeKind(fakeWindow({ ua: IPHONE_SAFARI, touch: 5, location: apple }), false), null);
  assert.equal(noticeKind(fakeWindow({ location: android }), true), null);
  assert.equal(noticeKind(fakeWindow({ ua: IPHONE_SAFARI, touch: 5, location: android }), false), null);
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)) };
}
const DAY = 24 * 60 * 60 * 1000;

test('"Not now" keeps the notice away for 14 days, then it can come back', () => {
  const store = memoryStorage();
  const now = Date.UTC(2026, 10, 30, 12);
  assert.equal(snoozed(store, now), false);
  snooze(store, now);
  assert.equal(snoozed(store, now + 1), true);
  assert.equal(snoozed(store, now + 13 * DAY), true);
  assert.equal(snoozed(store, now + 14 * DAY + 1), false);
});

test('a remembered date far in the future (a clock that was wrong) or junk keeps it away for 14 days at most', () => {
  const store = memoryStorage();
  const now = Date.UTC(2026, 10, 30, 12);
  store.setItem(SNOOZE_KEY, String(now + 400 * DAY));
  assert.equal(snoozed(store, now), false);
  store.setItem(SNOOZE_KEY, 'soon');
  assert.equal(snoozed(store, now), false);
});

test('storage that is blocked or full (private browsing) never breaks the page', () => {
  const broken = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.equal(snoozed(broken, Date.now()), false);
  assert.doesNotThrow(() => snooze(broken, Date.now()));
  assert.equal(snoozed(null, Date.now()), false);
  assert.doesNotThrow(() => snooze(null, Date.now()));
  assert.equal(storageOf({ get localStorage() { throw new Error('SecurityError'); } }), null);
});

test('the notice waits for the page to settle (2 to 3 seconds), never on the first paint', () => {
  assert.ok(NOTICE_DELAY_MS >= 2000 && NOTICE_DELAY_MS <= 3000, String(NOTICE_DELAY_MS));
});

test('the browser\'s install prompt is saved once for the whole page, not per screen: the welcome screen and the library both show InstallPrompt, and the event fires only once', () => {
  const src = readFileSync(new URL('../src/components/InstallPrompt.tsx', import.meta.url), 'utf8');
  const top = src.slice(0, src.indexOf('export function InstallPrompt'));
  assert.match(top, /window\.addEventListener\('beforeinstallprompt'/, 'listen when the module loads, before any screen mounts');
  assert.match(top, /window\.addEventListener\('appinstalled'/);
});
