// The free basics: a "Recent files" list on the home screen (kept on this device), Light / Dark / System with the
// phone's choice followed, and Share on an open file that falls back to a download.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addRecent, clearRecents, loadRecents, parseRecents, RECENTS_KEY, RECENTS_MAX, saveRecents } from '../src/lib/recents.ts';
import { loadThemeChoice, parseThemeChoice, resolveTheme, saveThemeChoice, THEME_CHOICE_KEY } from '../src/lib/theme-choice.ts';
import { shareOrDownload } from '../src/lib/share.ts';

const src = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const memory = () => { const data = new Map(); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, String(v)), removeItem: (k) => void data.delete(k) }; };
const entry = (id, at) => ({ id, name: `${id}.pdf`, openedAt: at });

test('recents: newest first, one row per file, capped', () => {
  let list = [];
  list = addRecent(list, entry('a', 1));
  list = addRecent(list, entry('b', 2));
  list = addRecent(list, entry('a', 3)); // opened again: moves to the top, no second row
  assert.deepEqual(list.map((r) => r.id), ['a', 'b']);
  assert.equal(list[0].openedAt, 3);
  for (let i = 0; i < RECENTS_MAX + 5; i++) list = addRecent(list, entry(`f${i}`, 10 + i));
  assert.equal(list.length, RECENTS_MAX);
  assert.equal(list[0].id, `f${RECENTS_MAX + 4}`);
});

test('recents: empty list, broken saves and clearing', () => {
  assert.deepEqual(parseRecents(null), [], 'empty state');
  assert.deepEqual(parseRecents('not json'), []);
  assert.deepEqual(parseRecents('{"a":1}'), []);
  assert.deepEqual(parseRecents(JSON.stringify([entry('ok', 5), { id: 1 }, null, { id: 'x', name: 'x' }])).map((r) => r.id), ['ok'], 'bad rows dropped');
  assert.deepEqual(clearRecents(), []);
});

test('recents are kept on the device and survive a reload; clearing is saved', () => {
  const store = memory();
  saveRecents([entry('a', 2), entry('b', 1)], store);
  assert.ok(store.data.has(RECENTS_KEY));
  assert.deepEqual(loadRecents(store).map((r) => r.id), ['a', 'b']);
  saveRecents(clearRecents(), store);
  assert.deepEqual(loadRecents(store), []);
  assert.deepEqual(loadRecents(null), [], 'no storage at all');
  assert.doesNotThrow(() => saveRecents([entry('a', 1)], { getItem: () => null, setItem: () => { throw new Error('full'); } }));
});

test('theme choice: Light, Dark or System; anything else is System', () => {
  assert.equal(parseThemeChoice('light'), 'light');
  assert.equal(parseThemeChoice('dark'), 'dark');
  assert.equal(parseThemeChoice('system'), 'system');
  assert.equal(parseThemeChoice('purple'), 'system');
  assert.equal(parseThemeChoice(null), 'system');
  const store = memory();
  assert.equal(loadThemeChoice(store), 'system', 'follows the phone until a choice is made');
  saveThemeChoice('dark', store);
  assert.equal(store.data.get(THEME_CHOICE_KEY), 'dark');
  assert.equal(loadThemeChoice(store), 'dark');
});

test('System follows the phone; Light and Dark ignore it', () => {
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
});

test('Share uses the share sheet; elsewhere it downloads; a cancelled share is quiet', async () => {
  const file = new File(['hi'], 'Notes.txt', { type: 'text/plain' });
  let saved = 0;
  const save = () => { saved += 1; };
  let sent;
  const phone = { canShare: () => true, share: async (data) => { sent = data; } };
  assert.equal(await shareOrDownload(file, phone, save), 'shared');
  assert.equal(sent.files[0].name, 'Notes.txt');
  assert.equal(saved, 0);
  assert.equal(await shareOrDownload(file, {}, save), 'downloaded', 'a desktop browser');
  assert.equal(saved, 1);
  const cancel = { canShare: () => true, share: async () => { throw new DOMException('closed', 'AbortError'); } };
  assert.equal(await shareOrDownload(file, cancel, save), 'cancelled');
  assert.equal(saved, 1, 'cancelling does not download');
  const broken = { canShare: () => true, share: async () => { throw new TypeError('no'); } };
  assert.equal(await shareOrDownload(file, broken, save), 'downloaded', 'a failed share falls back');
  assert.equal(saved, 2);
});

test('the screens use them: recents on home, theme choice in Settings, Share on the open file', () => {
  const app = src('App.tsx');
  const settings = src('components/SettingsPanel.tsx');
  assert.match(app, /RecentFiles/);
  assert.match(app, /matchMedia\('\(prefers-color-scheme: dark\)'\)/);
  assert.match(app, /shareOrDownload/);
  assert.match(settings, /role="radiogroup"[^>]*aria-labelledby="set-themeChoice-label"/);
  for (const word of ['Light', 'Dark', 'System']) assert.ok(settings.includes(word));
  const recent = src('components/RecentFiles.tsx');
  for (const text of ['Recent files', 'Clear list', 'No recent files yet', 'no longer on this device']) assert.ok(recent.includes(text), text);
});
