// Zoom out as far as the fit (the owner, 1 Dec 2026: "Bugs on zoom ... when zoom out its blur"). The Zoom out button
// and the - key stopped at 60%, while a big picture or a wide page fits the screen far lower: the button could never
// reach the whole page. Now they go down to the fit zoom when it is under 60%, and never past it, so the page is never
// smaller than the screen fits. A new file still opens fitted: portrait pages to the width.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitZoomFor, zoomOut, zoomOutFloor } from '../src/lib/fit.ts';
import { DEFAULT_SETTINGS } from '../src/lib/settings.ts';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('zoom out from 60% goes below 60% when the page fits lower, and stops at the fit', () => {
  assert.equal(zoomOutFloor(0.18), 0.18, 'a 2000 px picture on a phone fits at 18%');
  assert.equal(zoomOut(0.6, 0.18), 0.4);
  assert.equal(zoomOut(0.4, 0.18), 0.2);
  assert.equal(zoomOut(0.2, 0.18), 0.18, 'never past the fit');
  assert.equal(zoomOut(0.18, 0.18), 0.18);
});

test('when the page fits at 60% or more, zoom out still stops at 60%, never tinier', () => {
  assert.equal(zoomOutFloor(1.5), 0.6);
  assert.equal(zoomOut(0.8, 1.5), 0.6);
  assert.equal(zoomOut(0.6, 1.5), 0.6);
  assert.equal(zoomOutFloor(Number.NaN), 0.6, 'no fit known yet: 60%');
});

test('a page pinched smaller than the floor is not pushed back up by Zoom out', () => {
  assert.equal(zoomOut(0.3, 1.5), 0.3);
});

test('the Zoom out button and the - key use the fit floor, not a fixed 60%', () => {
  assert.doesNotMatch(app, /disabled=\{zoom <= 0\.6\}/, 'the button was stuck at 60%');
  assert.match(app, /disabled=\{zoom <= zoomOutFloor\(fitFloor\)\}/);
  assert.match(app, /onClick=\{\(\) => changeZoom\(zoomOut\(zoom, fitFloor\)\)\}/);
  assert.match(app, /event\.key === '-'\) setZoom\(\(z\) => zoomOut\(z, fitFloor\)\)/);
});

test('a new file opens at fit-to-width: fitting is on by default and opening a file fits it', () => {
  assert.equal(DEFAULT_SETTINGS.fitOnOpen, true);
  assert.match(app, /function resetReader\(\) \{[^}]*if \(settings\.fitOnOpen\) setFitToken/);
  const a4 = { width: 595, height: 842 };
  assert.equal(fitZoomFor(a4, { width: 358, height: 560 }, false), 0.6, 'phone: the width, not the whole page');
  assert.equal(fitZoomFor(a4, { width: 992, height: 1246 }, false), 1.5, 'iPad: the width, up to 150%');
});

test('turning the screen forgets the old fit, so Zoom out never goes under the fit of the new screen', () => {
  // Review of #67: a picture fitted at 36% on an iPad held upright, then turned sideways (fit 53%): Zoom out still went
  // down to 36%, a tiny page in the owner's 34-46% range. A new width drops the floor back to 60% until the next fit.
  const effect = app.match(/useEffect\(\(\) => \{[^\n]*innerWidth[^\n]*setFitFloor\(0\)[^\n]*\}, \[\]\);/);
  assert.ok(effect, 'App listens for a new screen width and resets the fit floor');
  assert.match(effect[0], /addEventListener\('resize'/);
  assert.match(effect[0], /removeEventListener\('resize'/);
  assert.match(effect[0], /innerWidth !== width/, 'only a new width: a phone bar sliding in changes the height only');
});
