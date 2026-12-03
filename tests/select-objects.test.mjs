// Select drawings, notes and pictures (the owner, 1 Dec 2026: "make keyboard support like copy and paste, undo and
// redo"; copy and paste need something selected first). The Pick tool: tap a line, a sticky note or a picture to select
// it, or draw a loop around several; a frame shows what is selected, and Delete removes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boundsOf, hitTest, lassoPick, photoBoxes, removePicked } from '../src/lib/select.ts';

const line = (id, points, extra = {}) => ({ id, tool: 'pen', color: '#000', size: 4, opacity: 1, points: points.map(([x, y]) => ({ x, y, pressure: 0.5 })), unit: 'page', ...extra });
const note = (id, x, y) => ({ id, tool: 'note', color: '#000', size: 4, opacity: 1, points: [{ x, y, pressure: 0.5 }], noteText: 'hi', unit: 'page' });
// A 600 x 800 page; a 300 x 200 photo on its own layer is fitted inside it: 600 x 400, from y = 200 to 600.
const layers = { layers: [{ id: 'base', name: 'Layer 1', visible: true }, { id: 'pic', name: 'Cat', visible: true, photo: { id: 'p1', width: 300, height: 200 } }], active: 'pic' };
const page = { width: 600, height: 800 };

test('tapping on a line selects it, even between its points; tapping beside it selects nothing', () => {
  const strokes = [line('a', [[100, 100], [300, 100]])];
  assert.deepEqual(hitTest(strokes, [], { x: 200, y: 103 }, 8), { strokes: ['a'], photos: [] });
  assert.deepEqual(hitTest(strokes, [], { x: 200, y: 140 }, 8), { strokes: [], photos: [] });
});

test('tapping inside a sticky note selects it (its whole box, not only its corner)', () => {
  const strokes = [note('n', 50, 50)];
  assert.deepEqual(hitTest(strokes, [], { x: 150, y: 90 }, 8).strokes, ['n']);
  assert.deepEqual(hitTest(strokes, [], { x: 250, y: 90 }, 8).strokes, []);
});

test('tapping a picture selects its layer; a line drawn on top of it wins', () => {
  const photos = photoBoxes(layers, page.width, page.height);
  assert.deepEqual(photos, [{ id: 'pic', x: 0, y: 200, width: 600, height: 400 }]);
  assert.deepEqual(hitTest([], photos, { x: 300, y: 300 }, 8), { strokes: [], photos: ['pic'] });
  assert.deepEqual(hitTest([], photos, { x: 300, y: 700 }, 8), { strokes: [], photos: [] }, 'below the picture');
  assert.deepEqual(hitTest([line('top', [[250, 300], [350, 300]])], photos, { x: 300, y: 301 }, 8), { strokes: ['top'], photos: [] });
  const hidden = { ...layers, layers: [layers.layers[0], { ...layers.layers[1], visible: false }] };
  assert.deepEqual(photoBoxes(hidden, page.width, page.height), [], 'a hidden picture cannot be picked');
});

test('a loop drawn around things selects what is inside it and leaves the rest', () => {
  const strokes = [line('in', [[110, 110], [150, 130]]), note('noteIn', 120, 160), line('out', [[400, 400], [450, 450]])];
  const loop = [[100, 100], [300, 100], [300, 300], [100, 300]].map(([x, y]) => ({ x, y }));
  assert.deepEqual(lassoPick(strokes, photoBoxes(layers, page.width, page.height), loop), { strokes: ['in', 'noteIn'], photos: [] });
  const big = [[0, 150], [600, 150], [600, 650], [0, 650]].map(([x, y]) => ({ x, y }));
  assert.deepEqual(lassoPick(strokes, photoBoxes(layers, page.width, page.height), big).photos, ['pic'], 'the picture is inside the big loop');
});

test('the frame goes around everything selected', () => {
  const strokes = [line('a', [[100, 100], [200, 120]]), note('n', 300, 50)];
  const frame = boundsOf(strokes, [], { strokes: ['a', 'n'], photos: [] });
  assert.deepEqual(frame, { x: 98, y: 50, width: 342, height: 72 });
  assert.equal(boundsOf(strokes, [], { strokes: [], photos: [] }), null);
});

test('Delete removes the selected lines and notes, and the selected picture (its layer and drawings stay)', () => {
  const strokes = [line('a', [[1, 1], [2, 2]]), note('n', 5, 5), line('keep', [[9, 9], [10, 10]], { layer: 'pic' })];
  const out = removePicked(strokes, layers, { strokes: ['a', 'n'], photos: ['pic'] });
  assert.deepEqual(out.strokes.map((s) => s.id), ['keep']);
  assert.equal(out.layers.layers.length, 2, 'the layer stays');
  assert.equal(out.layers.layers[1].photo, undefined, 'its picture is gone');
  assert.deepEqual(out.gonePhotos, ['p1'], 'so the app can free it from the device');
});

test('the drawing toolbar has a Pick tool, loaded only when used, and Delete works while something is selected', () => {
  const tools = readFileSync(new URL('../src/components/DrawingTools.tsx', import.meta.url), 'utf8');
  assert.match(tools, /id: 'pick' as const, label: 'Select drawings, notes and pictures'/);
  assert.match(tools, /lazy\(\(\) => import\('\.\/PickLayer'\)/, 'the Pick code is not in the first load');
  assert.match(tools, /tool === 'pick' && <Suspense/);
  const pick = readFileSync(new URL('../src/components/PickLayer.tsx', import.meta.url), 'utf8');
  assert.match(pick, /event\.key === 'Delete' \|\| event\.key === 'Backspace'/);
  assert.match(pick, /target\.tagName === 'INPUT'/, 'never while typing in a box');
  assert.match(pick, /\.pick-frame\{/, 'its look comes with it');
});

// Review fix: while Pick's code is still loading (a slow phone network), the page's own drawing layer is the one under
// the finger. With Pick on, it must never draw: a stroke there left a line nobody asked for.
test('with Pick on, the drawing layer itself never draws a line', async () => {
  const { createDrawingEngineState, handleDrawingPointerDown, handleDrawingPointerMove, handleDrawingPointerUp } = await import('../src/lib/storage.ts');
  const box = { left: 0, top: 0, width: 390, height: 600 };
  let strokes = [];
  const cfg = { width: 390, height: 600, tool: 'pick', color: '#000', size: 4, opacity: 1, strokes, onChange(next) { strokes = next; } };
  for (const pointerType of ['touch', 'pen', 'mouse']) {
    const engine = createDrawingEngineState();
    const down = handleDrawingPointerDown(engine, { pointerId: 1, pointerType, pressure: 0.5, clientX: 40, clientY: 80, box, now: 1000 }, cfg);
    handleDrawingPointerMove(engine, { pointerId: 1, pointerType, pressure: 0.5, clientX: 160, clientY: 140, box, now: 1016 }, cfg);
    handleDrawingPointerUp(engine, { pointerId: 1, pointerType, pressure: 0.5, clientX: 160, clientY: 140, box, now: 1032 }, cfg);
    assert.equal(down.captured, false, `${pointerType}: the touch is left alone`);
    assert.equal(strokes.length, 0, `${pointerType}: nothing drawn`);
  }
});

// Review fix: Pick's code loads the first time it is used. Offline (a plane) or after a new version went live (the old
// file is gone), that load fails; it must not take the whole reader down to "Something went wrong".
test('if Pick cannot load, the reader stays up and says so', () => {
  const tools = readFileSync(new URL('../src/components/DrawingTools.tsx', import.meta.url), 'utf8');
  assert.ok(/import\('\.\/PickLayer'\)\.catch\(/.test(tools), 'a failed load is caught');
  assert.ok(/Pick could not load\. Check your internet connection, then reload PipReader\./.test(tools), 'in plain words');
});
