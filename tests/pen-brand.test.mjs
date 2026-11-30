// PipReader for S Pen and Apple Pencil (the owner, 30 Nov 2026: "this is specially for samsung users... use their s pen
// to make art... sell it that it's made for samsung because the dev has s26 ultra", and "ipad users... the dev has ipad
// too"). Said the way that is true and safe: tuned for S Pen and Apple Pencil, by a developer who draws on a Galaxy S26
// Ultra and an iPad, with whose trademarks they are and that neither company made or endorses PipReader. Never
// "official", "Made for Samsung" or Apple's licensed "Made for iPad" badge: those say a company stands behind it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const app = read('src/App.tsx');
const manifest = JSON.parse(read('public/manifest.webmanifest'));

test('the home screen and the welcome say it: tuned for S Pen and Apple Pencil', () => {
  assert.match(app, /Tuned for S Pen and Apple Pencil/);
  assert.match(app, /S Pen on a Galaxy or Apple Pencil on an iPad/);
  assert.match(manifest.description, /S Pen and Apple Pencil/);
});

test('why: the developer draws on a Galaxy S26 Ultra and an iPad, and what the pens can do here', () => {
  assert.match(app, /a developer who draws on a Galaxy S26 Ultra and an iPad/);
  for (const feature of ['pressure', 'tilt', 'hover', 'side-button eraser', 'palm rejection']) assert.match(app, new RegExp(feature));
});

test('whose trademarks they are, and that neither company made or endorses PipReader', () => {
  assert.match(app, /S Pen and Galaxy are trademarks of Samsung Electronics/);
  assert.match(app, /Apple Pencil and iPad are trademarks of Apple Inc\./);
  assert.match(app, /not made or endorsed by Samsung or Apple/);
});

test('never words that say a company stands behind it', () => {
  for (const text of [app, JSON.stringify(manifest)]) {
    assert.doesNotMatch(text, /made for samsung|made for ipad|made for iphone|official (samsung|s pen|apple)|samsung (approved|certified)|apple (approved|certified)/i);
  }
});
