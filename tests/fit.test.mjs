// A file opens fitted to its screen (src/lib/fit.ts): pictures and landscape pages whole, portrait pages to the width.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitZoomFor, clampZoom, isPicture, MIN_ZOOM } from '../src/lib/fit.ts';

const phone = { width: 358, height: 560 }, desktop = { width: 1150, height: 640 };
test('a big landscape picture opens whole on a phone and on a desktop', () => {
  const shot = { width: 2000, height: 1140 };
  assert.ok(fitZoomFor(shot, phone, true) * shot.width <= phone.width);
  assert.ok(fitZoomFor(shot, desktop, true) * shot.height <= desktop.height + 1);
});
test('a portrait page fills the width to read, but never above 150%', () => {
  const a4 = { width: 595, height: 842 };
  assert.equal(fitZoomFor(a4, phone, false), 0.6);
  assert.equal(fitZoomFor(a4, desktop, false), 1.5);
});
test('a portrait photo opens whole, not to the width', () => {
  const photo = { width: 3000, height: 4000 };
  assert.ok(fitZoomFor(photo, desktop, true) * photo.height <= desktop.height + 1);
});
test('the zoom stays between 10% and 200%, and nonsense sizes give 100%', () => {
  assert.equal(clampZoom(0.01), MIN_ZOOM);
  assert.equal(clampZoom(5), 2);
  assert.equal(fitZoomFor({ width: 0, height: 0 }, phone, true), 1);
});
test('pictures are known by their type or their name', () => {
  assert.ok(isPicture({ name: 'Screenshot.png' }));
  assert.ok(isPicture({ name: 'x', type: 'image/webp' }));
  assert.ok(!isPicture({ name: 'guide.pdf', type: 'application/pdf' }));
});
