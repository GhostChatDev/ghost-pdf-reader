// S Pen and Apple Pencil (the owner, 30 Nov 2026: "make s pen support the pip reader"). Pressure already shapes pen and
// pencil lines. Now: holding the S Pen's side button (or turning a pen to its eraser end) erases whatever tool is
// picked; and once a pen has touched the page, a finger never draws again: one finger moves the page (two zoom it),
// like Procreate, so a resting palm or a scrolling finger can't leave a mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrawingEngineState, handleDrawingPointerDown, handleDrawingPointerMove, handleDrawingPointerUp, penMemory } from '../src/lib/storage.ts';

const BOX = { left: 0, top: 0, width: 400, height: 600 };
function setup() {
  let strokes = [];
  const state = createDrawingEngineState();
  const cfg = { width: 400, height: 600, tool: 'pen', color: '#172a26', size: 4, opacity: 1, get strokes() { return strokes; }, onChange(next) { strokes = next; } };
  const ev = (o) => ({ pressure: 0.6, box: BOX, ...o });
  const line = (pointerType, from, to, extra = {}, id = 1, now = 1000) => {
    handleDrawingPointerDown(state, ev({ pointerId: id, pointerType, clientX: from[0], clientY: from[1], now, ...extra }), cfg);
    const moved = handleDrawingPointerMove(state, ev({ pointerId: id, pointerType, clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2, now: now + 10, ...extra }), cfg);
    const end = handleDrawingPointerMove(state, ev({ pointerId: id, pointerType, clientX: to[0], clientY: to[1], now: now + 20, ...extra }), cfg);
    handleDrawingPointerUp(state, ev({ pointerId: id, pointerType, clientX: to[0], clientY: to[1], now: now + 30, ...extra }), cfg);
    return [moved, end];
  };
  return { state, cfg, line, strokes: () => strokes };
}

test.beforeEach(() => { penMemory.seen = false; });

test('holding the S Pen side button erases, whatever tool is picked', () => {
  const s = setup();
  s.line('pen', [50, 50], [200, 50]);
  assert.equal(s.strokes().length, 1, 'a pen line');
  s.line('pen', [120, 40], [130, 60], { buttons: 2 }, 2, 3000); // the side button (the barrel button) held
  assert.equal(s.strokes().length, 0, 'the side button rubbed it out, though the tool is the pen');
  s.line('pen', [50, 300], [200, 300], {}, 3, 5000);
  assert.equal(s.strokes().length, 1, 'let go of the button: the pen draws again');
});

test("a pen turned to its eraser end erases too", () => {
  const s = setup();
  s.line('pen', [50, 50], [200, 50]);
  s.line('pen', [120, 40], [130, 60], { buttons: 32 }, 2, 3000);
  assert.equal(s.strokes().length, 0);
});

test('once a pen has touched the page, one finger moves the page instead of drawing', () => {
  const s = setup();
  s.line('touch', [50, 50], [200, 50], {}, 1, 1000);
  assert.equal(s.strokes().length, 1, 'with no pen yet, a finger draws (as before)');
  s.line('pen', [50, 200], [200, 200], {}, 2, 2000);
  assert.equal(s.strokes().length, 2);
  const [moved] = s.line('touch', [100, 400], [100, 300], {}, 3, 9000); // long after the pen: the old 0.8 s window is over
  assert.equal(s.strokes().length, 2, 'the finger left no mark');
  assert.ok(moved.scroll && moved.scroll.dy < 0, 'the finger moves the page');
  assert.equal(penMemory.seen, true, 'remembered for this visit, across pages and tools');
});

// Review, 30 Nov 2026: a pen hovering just above the screen (S Pen, Apple Pencil: moves with no pressure, no button)
// kept pushing back the moment fingers count again, so a finger drag did nothing. Only a pen touching counts.
test('a hovering pen never stops a finger from moving the page', () => {
  const s = setup();
  s.line('pen', [50, 200], [200, 200], {}, 2, 2000);
  for (let t = 9000; t <= 9400; t += 100) handleDrawingPointerMove(s.state, { pointerId: 2, pointerType: 'pen', pressure: 0, buttons: 0, clientX: 120, clientY: 300, box: { left: 0, top: 0, width: 400, height: 600 }, now: t }, s.cfg);
  const [moved] = s.line('touch', [100, 400], [100, 300], {}, 3, 9500);
  assert.ok(moved.scroll && moved.scroll.dy < 0, 'the finger moves the page while the pen hovers');
});

test('the side button never opens the browser menu on the drawing layer while drawing', async () => {
  const { readFileSync } = await import('node:fs');
  const tools = readFileSync('src/components/DrawingTools.tsx', 'utf8');
  assert.match(tools, /onContextMenu=\{\(event\) => \{ if \(tool !== 'select'\) event\.preventDefault\(\); \}\}/);
});
