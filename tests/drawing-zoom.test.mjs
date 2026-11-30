// Drawings stay on the page when you zoom (found reviewing #44, 30 Nov 2026): a line drawn in the middle of the page at
// 150% slid to 44% and then 40% of the page at each zoom step, because lines were kept in screen pixels of the zoom
// they were drawn at. New lines are kept in page units (the page at 100%, which the PNG and PDF exports already use),
// and lines kept the old way are pinned once where they show now.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toPageUnits } from '../src/lib/storage.ts';

const old = { id: 'a', tool: 'pen', color: '#000', size: 9, opacity: 1, points: [{ x: 300, y: 150, pressure: 0.5 }, { x: 450, y: 150, pressure: 0.5 }] };
const note = { id: 'n', tool: 'note', color: '#000', size: 6, opacity: 1, points: [{ x: 150, y: 300, pressure: 0.5 }], noteText: 'hi' };

test('lines kept the old way (screen pixels at the zoom shown) become page units, where they show now', () => {
  const [line, sticky] = toPageUnits([old, note], 1.5);
  assert.equal(line.unit, 'page');
  assert.deepEqual(line.points.map((p) => [p.x, p.y]), [[200, 100], [300, 100]]);
  assert.equal(line.size, 6, 'the width shown now');
  assert.deepEqual([sticky.points[0].x, sticky.points[0].y], [100, 200]);
  assert.equal(sticky.noteText, 'hi');
});

test('lines already in page units are left alone, so pinning twice changes nothing', () => {
  const once = toPageUnits([old], 1.5);
  assert.deepEqual(toPageUnits(once, 2), once);
  assert.equal(toPageUnits(once, 2)[0], once[0], 'the same line, untouched');
});

test('nothing to pin at an unknown zoom', () => {
  assert.deepEqual(toPageUnits([old], 0), [old]);
});
