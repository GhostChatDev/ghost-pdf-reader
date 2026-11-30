// PipReader's own brushes (the owner, 30 Nov 2026: "add samsung brush in the list of draw... get only free samsung brush
// or make our own brush. Add iphone brush too for ipad users"). Samsung's and Apple's brushes are theirs, so these are
// our own, of the kinds artists reach for on a Galaxy with S Pen and an iPad with Apple Pencil: fountain pen,
// calligraphy, watercolour, crayon, airbrush, monoline. And the pen's tilt and hover are used, where the pen reports them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRUSHES, brushLook, brushWidth, isLibraryBrush } from '../src/lib/brushes.ts';
import { createDrawingEngineState, handleDrawingPointerDown, handleDrawingPointerMove, handleDrawingPointerUp, penMemory } from '../src/lib/storage.ts';

const pt = (x, y, extra = {}) => ({ x, y, pressure: 0.5, pointerType: 'pen', ...extra });
const stroke = (tool, extra = {}) => ({ id: 's', tool, color: '#000', size: 10, opacity: 1, points: [], pointerType: 'pen', unit: 'page', ...extra });

test('six brushes of our own, with plain names and no one else\'s brand', () => {
  assert.deepEqual(BRUSHES.map((b) => b.id), ['fountain', 'calligraphy', 'watercolor', 'crayon', 'airbrush', 'monoline']);
  for (const b of BRUSHES) {
    assert.ok(b.label.length > 3 && b.hint.length > 10, `${b.id} says what it is`);
    assert.doesNotMatch(`${b.label} ${b.hint}`, /samsung|galaxy|apple|iphone|ipad|procreate/i, 'our own names');
  }
  assert.equal(isLibraryBrush('watercolor'), true);
  assert.equal(isLibraryBrush('pen'), false, 'the classic tools keep their own buttons');
});

test('fountain pen: thicker pressed hard or drawn slowly, tapered at both ends', () => {
  const s = stroke('fountain');
  const slow = brushWidth(s, pt(0, 0, { t: 0 }), pt(2, 0, { t: 20 }), 5, 20);
  const fast = brushWidth(s, pt(0, 0, { t: 0 }), pt(40, 0, { t: 20 }), 5, 20);
  assert.ok(slow > fast, `slow ${slow} > fast ${fast}`);
  const soft = brushWidth(s, pt(0, 0, { t: 0, pressure: 0.2 }), pt(5, 0, { t: 20, pressure: 0.2 }), 5, 20);
  const hard = brushWidth(s, pt(0, 0, { t: 0, pressure: 0.9 }), pt(5, 0, { t: 20, pressure: 0.9 }), 5, 20);
  assert.ok(hard > soft, 'pressure');
  const start = brushWidth(s, pt(0, 0, { t: 0 }), pt(5, 0, { t: 20 }), 1, 20);
  const end = brushWidth(s, pt(0, 0, { t: 0 }), pt(5, 0, { t: 20 }), 19, 20);
  const middle = brushWidth(s, pt(0, 0, { t: 0 }), pt(5, 0, { t: 20 }), 10, 20);
  assert.ok(start < middle && end < middle, `tapered: ${start} < ${middle} > ${end}`);
});

test('calligraphy: a flat nib, thick across it and thin along it; the nib follows the pen\'s angle when it reports one', () => {
  const s = stroke('calligraphy');
  // Default nib at 45 degrees: a stroke along it (down-right) is thin, across it (up-right) is thick.
  const along = brushWidth(s, pt(0, 0), pt(10, 10), 5, 10);
  const across = brushWidth(s, pt(0, 10), pt(10, 0), 5, 10);
  assert.ok(across > along * 2, `across ${across} vs along ${along}`);
  // The pen turned so its nib lies flat (azimuth 0): now a level stroke is the thin one.
  const level = brushWidth(s, pt(0, 0, { azimuth: 0 }), pt(10, 0, { azimuth: 0 }), 5, 10);
  const upright = brushWidth(s, pt(0, 0, { azimuth: 0 }), pt(0, 10, { azimuth: 0 }), 5, 10);
  assert.ok(upright > level * 2, `upright ${upright} vs level ${level}`);
});

test('monoline is one even width; watercolour and airbrush are wide, soft and see-through; crayon is grainy', () => {
  const m = stroke('monoline');
  assert.equal(brushWidth(m, pt(0, 0, { pressure: 0.1 }), pt(5, 0, { pressure: 0.1 }), 3, 9), 10);
  assert.equal(brushWidth(m, pt(0, 0, { pressure: 1 }), pt(30, 0, { pressure: 1 }), 3, 9), 10);
  assert.ok(brushWidth(stroke('watercolor'), pt(0, 0), pt(5, 0), 3, 9) > 15);
  assert.ok(brushWidth(stroke('airbrush'), pt(0, 0), pt(5, 0), 3, 9) > 25);
  assert.ok(brushLook(stroke('watercolor')).blur > 0 && brushLook(stroke('watercolor')).alpha < 0.6);
  assert.ok(brushLook(stroke('airbrush')).blur > brushLook(stroke('watercolor')).blur);
  assert.equal(brushLook(stroke('crayon')).grain, true);
  assert.equal(brushLook(stroke('monoline')).grain, false);
  assert.equal(brushWidth(stroke('pen'), pt(0, 0), pt(5, 0), 1, 3), null, 'the classic tools keep their own widths');
});

test('a tilted pencil shades: wider the flatter the pen is held', () => {
  const s = stroke('pencil');
  const upright = brushWidth(s, pt(0, 0, { tilt: 0 }), pt(5, 0, { tilt: 0 }), 2, 6);
  const flat = brushWidth(s, pt(0, 0, { tilt: 0.8 }), pt(5, 0, { tilt: 0.8 }), 2, 6);
  assert.equal(upright, null, 'held upright: the pencil as before');
  assert.ok(flat > 15, `held flat it shades wide (${flat})`);
});

test('the engine keeps the pen\'s tilt, its angle and the time with each point (where the pen reports them)', () => {
  penMemory.seen = false;
  let strokes = [];
  const state = createDrawingEngineState();
  const cfg = { width: 400, height: 600, tool: 'calligraphy', color: '#000', size: 6, opacity: 1, get strokes() { return strokes; }, onChange(n) { strokes = n; } };
  const e = (x, now, extra = {}) => ({ pointerId: 1, pointerType: 'pen', pressure: 0.6, clientX: x, clientY: 100, box: { left: 0, top: 0, width: 400, height: 600 }, now, tiltX: 30, tiltY: 0, ...extra });
  handleDrawingPointerDown(state, e(10, 1000), cfg);
  handleDrawingPointerMove(state, e(60, 1016), cfg);
  handleDrawingPointerUp(state, e(60, 1032), cfg);
  const [line] = strokes;
  assert.equal(line.tool, 'calligraphy');
  assert.ok(line.points.every((p) => p.tilt > 0.2 && p.tilt < 0.5), `tilt from tiltX 30 degrees (${line.points.map((p) => p.tilt)})`);
  assert.ok(line.points.every((p) => Math.abs(p.azimuth) < 0.01), 'tilted toward the right: angle 0');
  assert.deepEqual(line.points.map((p) => p.t), [1000, 1016]);
  // A finger has no tilt: nothing extra kept. (A new visit: after a pen, a finger moves the page instead of drawing.)
  strokes = [];
  penMemory.seen = false;
  const f = createDrawingEngineState();
  handleDrawingPointerDown(f, { ...e(10, 5000), pointerType: 'touch', pointerId: 2 }, cfg);
  handleDrawingPointerMove(f, { ...e(60, 5016), pointerType: 'touch', pointerId: 2 }, cfg);
  handleDrawingPointerUp(f, { ...e(60, 5032), pointerType: 'touch', pointerId: 2 }, cfg);
  assert.ok(strokes[0].points.every((p) => p.tilt === undefined && p.azimuth === undefined));
});
