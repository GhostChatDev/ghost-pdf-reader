// The README and the in-app Privacy notice say what PipReader does after 30 Nov 2026 (the owner: "update the docs...
// the keypoints only, important parts"): for readers, not how it's made. Pen wording stays trademark-safe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const readme = read('README.md');
const app = read('src/App.tsx');
const privacy = app.slice(app.indexOf('Privacy, plainly.'), app.indexOf('</section>', app.indexOf('Privacy, plainly.')));

test('the README lists what you can do now, in plain words', () => {
  for (const brush of ['fountain pen', 'calligraphy', 'watercolour', 'crayon', 'airbrush', 'monoline']) assert.match(readme, new RegExp(brush, 'i'), brush);
  assert.match(readme, /Tuned for S Pen and Apple Pencil/);
  assert.match(readme, /hover ring/);
  assert.match(readme, /tilt/);
  assert.match(readme, /sideways/);
  assert.match(readme, /☰/);
  for (const action of ['Delete', 'Save a copy', 'Share', 'Picture']) assert.match(readme, new RegExp(`\\*\\*${action}`), action);
  for (const mood of ['Sunny', 'Create', 'Glow', 'Lift']) assert.match(readme, new RegExp(mood), mood);
});

test('the README no longer says a refresh clears the library', () => {
  assert.doesNotMatch(readme, /refresh clears the library/);
  assert.doesNotMatch(readme, /deliberately not persisted/);
  assert.match(readme, /survives a refresh/);
});

test('Privacy says where Save a copy, Share, Picture and the music go', () => {
  assert.match(privacy, /Save a copy/);
  assert.match(privacy, /Share/);
  assert.match(privacy, /app you pick/);
  assert.match(privacy, /Picture/);
  assert.match(privacy, /focus music/i);
});

test('never words that say a company stands behind it, in the README too', () => {
  assert.doesNotMatch(readme, /made for samsung|made for ipad|made for iphone|official (samsung|s pen|apple)/i);
  assert.match(readme, /not made or endorsed by Samsung or Apple/);
});

test('no API key in PipReader: the README never asks a reader for one', () => {
  assert.doesNotMatch(readme, /sk-or-|OPENROUTER_API_KEY=\S/);
});
