import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const apps = read('src/lib/ghost-apps.ts');
const menu = read('src/components/GhostAppsMenu.tsx');
const app = read('src/App.tsx');
const settings = read('src/components/SettingsPanel.tsx');

test('the Ghost apps list has Ghost Chat, Ghost Translate and PipReader, each a https link', () => {
  for (const name of ['Ghost Chat', 'Ghost Translate', 'PipReader']) assert.match(apps, new RegExp(`name: '${name}'`));
  assert.match(apps, /href: 'https:\/\/ghostchat\.tech'/);
  assert.match(apps, /href: 'https:\/\/reader\.ghostchat\.tech'/);
  assert.equal((apps.match(/href: 'https:\/\//g) || []).length, 3);
});

test('the header shows the Ghost apps menu, made of plain links that open in a new tab', () => {
  assert.match(app, /import GhostAppsMenu from '\.\/components\/GhostAppsMenu'/);
  const header = app.slice(app.indexOf('<header className="topbar">'), app.indexOf('</header>'));
  assert.match(header, /<GhostAppsMenu \/>/);
  assert.match(menu, /aria-label="Ghost apps"/);
  assert.match(menu, /<a [^>]*href=\{item\.href\}[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
});

test('settings has a Get Ghost Chat card about bigger questions, pictures and coding', () => {
  assert.match(settings, /Get Ghost Chat/);
  for (const word of ['bigger questions', 'pictures', 'coding']) assert.match(settings.toLowerCase(), new RegExp(word));
  assert.match(settings, /href=\{GHOST_CHAT_URL\}/);
});

test('links only: the menu and the card send no messages and touch no sign-in', () => {
  for (const source of [apps, menu]) {
    assert.doesNotMatch(source, /postMessage|askGhostChat|fetch\(|sign-in|localStorage/);
  }
});
