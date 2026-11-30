// Procreate-style zoom (src/lib/pinch.ts; the owner, 30 Nov 2026: "zoom the actual project just like pro create zoom in
// and zoom out, both whole project and image"). While pinching, the page and its drawing scale live as one picture; on
// letting go the page is drawn sharp at the new zoom and the spot that was under the fingers stays under them; a quick
// pinch in fits the page to the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anchorDelta, distance, heldScale, midpoint, pinchEnd, wheelScale } from '../src/lib/pinch.ts';

test('two fingers: their distance and the point between them', () => {
  assert.equal(distance({ x: 0, y: 0 }, { x: 30, y: 40 }), 50);
  assert.deepEqual(midpoint({ x: 10, y: 20 }, { x: 30, y: 60 }), { x: 20, y: 40 });
});

test('while pinching the scale is held so the zoom stays between 10% and 200%', () => {
  assert.equal(heldScale(1, 1.5, 0.1, 2), 1.5);
  assert.equal(heldScale(1, 3, 0.1, 2), 2, 'never past 200%');
  assert.ok(Math.abs(heldScale(0.5, 0.1, 0.1, 2) - 0.2) < 1e-9, 'never under 10%');
});

test('letting go: the zoom it was pinched to, or a quick pinch in fits the page, like Procreate', () => {
  assert.deepEqual(pinchEnd({ zoom: 1, scale: 1.37, ms: 600, min: 0.1, max: 2 }), { fit: false, zoom: 1.37 });
  assert.deepEqual(pinchEnd({ zoom: 1.5, scale: 2, ms: 600, min: 0.1, max: 2 }), { fit: false, zoom: 2 });
  assert.deepEqual(pinchEnd({ zoom: 1.2, scale: 0.55, ms: 220, min: 0.1, max: 2 }), { fit: true }, 'quick and small: fit');
  assert.deepEqual(pinchEnd({ zoom: 1.2, scale: 0.55, ms: 900, min: 0.1, max: 2 }), { fit: false, zoom: 0.66 }, 'slow: just zoom out');
  assert.deepEqual(pinchEnd({ zoom: 1.2, scale: 0.9, ms: 150, min: 0.1, max: 2 }), { fit: false, zoom: 1.08 }, 'a quick small wobble is not a fit');
});

test('after the sharp redraw, the scroll that puts the spot under the fingers back under them', () => {
  // The middle of the page was under the fingers; now the page is 1000 x 1400 at (20, 100) and the fingers are at (200, 400).
  assert.deepEqual(anchorDelta({ fraction: { x: 0.5, y: 0.5 }, target: { x: 200, y: 400 }, page: { left: 20, top: 100, width: 1000, height: 1400 } }), { dx: 320, dy: 400 });
  // Already in place: nothing to scroll.
  assert.deepEqual(anchorDelta({ fraction: { x: 0, y: 0 }, target: { x: 20, y: 100 }, page: { left: 20, top: 100, width: 500, height: 700 } }), { dx: 0, dy: 0 });
});

test('a trackpad pinch (ctrl + wheel) zooms smoothly: in and out by the same amount, a huge jump capped', () => {
  assert.ok(wheelScale(-20) > 1 && wheelScale(20) < 1);
  assert.ok(Math.abs(wheelScale(-20) * wheelScale(20) - 1) < 1e-9);
  assert.equal(wheelScale(0), 1);
  assert.equal(wheelScale(5000), wheelScale(60), 'one event never jumps more than a step');
});
