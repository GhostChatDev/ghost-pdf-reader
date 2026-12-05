// The owner, 30 Nov 2026: "when pressing the button on s pen it doesnt erase". PipReader picked the eraser only when
// the pen came down with the button already held, then kept that tool for the whole line. A pen that reports its
// button a moment after touching (Windows and ChromeOS pens, and the S Pen once the Android app hands its button on as
// the eraser end) drew on. Now the button is followed while the pen is down: pressed, the line so far stays and the pen
// erases from there; let go, it draws again from there as a new line. A dab drawn in the moment before the button
// shows is dropped, as is a tail drawn in the moment after it is let go just before lifting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrawingEngineState, handleDrawingPointerDown, handleDrawingPointerMove, handleDrawingPointerUp, penMemory } from '../src/lib/storage.ts';

const BOX = { left: 0, top: 0, width: 400, height: 600 };
// A line across the page at y = 300 (A), already drawn.
const A = { id: 'A', tool: 'pen', color: '#172a26', size: 4, opacity: 1, unit: 'page', points: [20, 100, 200, 300, 380].map((x) => ({ x, y: 300, pressure: 0.5 })) };

function setup(extra = {}) {
  let strokes = [A];
  let changes = 0;
  const state = createDrawingEngineState();
  const cfg = { width: 400, height: 600, tool: 'pen', color: '#e56b6f', size: 4, opacity: 1, get strokes() { return strokes; }, onChange(next) { strokes = next; changes += 1; }, ...extra };
  // One pen on the page, straight down at x = 200: [y, buttons, ms after it touched], the first is the touch.
  const pen = (steps, end = 'pointerup') => {
    const ev = ([y, buttons, t]) => ({ pointerId: 5, pointerType: 'pen', pressure: 0.6, buttons, clientX: 200, clientY: y, box: BOX, now: 10000 + t });
    handleDrawingPointerDown(state, ev(steps[0]), cfg);
    for (const step of steps.slice(1)) handleDrawingPointerMove(state, ev(step), cfg);
    const [y, , t] = steps[steps.length - 1];
    handleDrawingPointerUp(state, { ...ev([y, 0, t + 20]), ...(end === 'pointercancel' ? { pressure: 0 } : {}) }, cfg);
  };
  const lines = () => strokes.map((s) => ({ id: s.id === 'A' ? 'A' : 'new', tool: s.tool, from: s.points[0].y, to: s.points[s.points.length - 1].y }));
  return { state, cfg, pen, lines, changes: () => changes };
}

test.beforeEach(() => { penMemory.seen = false; });

test('the side button pressed mid-line: the line so far stays, the pen erases from there, and draws again once it is let go', () => {
  const s = setup();
  s.pen([[100, 1, 0], [150, 1, 100], [200, 1, 200], [250, 3, 260], [300, 3, 300], [350, 3, 340], [400, 1, 400], [450, 1, 500], [500, 1, 600]]);
  assert.deepEqual(s.lines(), [
    { id: 'new', tool: 'pen', from: 100, to: 200 }, // drawn before the button
    { id: 'new', tool: 'pen', from: 400, to: 500 }, // drawn after it was let go: a new line
  ], 'line A, crossed while the button was held, is rubbed out');
});

test('the button held from the touch but reported from the first move: no dab is left, it erases', () => {
  const s = setup();
  s.pen([[240, 1, 0], [255, 1, 8], [275, 2, 16], [300, 2, 40], [340, 2, 80]]); // a short dab before the button showed
  assert.deepEqual(s.lines(), [], 'line A rubbed out, and no pen dab where the pen came down');
});

test('the button let go while the pen is still down: erasing stops there and the pen draws on as a new line', () => {
  const s = setup();
  s.pen([[260, 2, 0], [300, 2, 50], [340, 2, 100], [400, 0, 200], [450, 1, 300], [520, 1, 400]]);
  assert.deepEqual(s.lines(), [{ id: 'new', tool: 'pen', from: 400, to: 520 }]);
});

test('let go just before lifting: no stray tail', () => {
  const s = setup();
  s.pen([[260, 2, 0], [300, 2, 50], [340, 2, 100], [344, 1, 130], [346, 1, 140]]);
  assert.deepEqual(s.lines(), [], 'A rubbed out; the 20 ms after letting go leave no mark');
});

test('a pen turned to its eraser end (buttons 32) mid-line erases too', () => {
  const s = setup();
  s.pen([[100, 1, 0], [200, 1, 200], [260, 32, 260], [300, 32, 300], [340, 32, 340]]);
  assert.deepEqual(s.lines(), [{ id: 'new', tool: 'pen', from: 100, to: 200 }]);
});

test('the browser takes the pen (pointercancel) while the button is held: what was rubbed out stays rubbed out, no stray line', () => {
  const s = setup();
  s.pen([[260, 1, 0], [280, 2, 10], [300, 2, 40], [320, 2, 60]], 'pointercancel');
  assert.deepEqual(s.lines(), []);
});

test('with "Pen side button erases" off, the button changes nothing', () => {
  const s = setup({ sideButtonErases: false });
  s.pen([[100, 1, 0], [200, 1, 200], [260, 3, 260], [300, 3, 300], [340, 3, 340]]);
  assert.deepEqual(s.lines(), [{ id: 'A', tool: 'pen', from: 300, to: 300 }, { id: 'new', tool: 'pen', from: 100, to: 340 }]);
});

test('with the eraser picked, the button keeps erasing (one stroke, nothing drawn)', () => {
  const s = setup({ tool: 'eraser' });
  s.pen([[260, 1, 0], [300, 3, 50], [340, 1, 100], [360, 1, 150]]);
  assert.deepEqual(s.lines(), []);
});

test('with the sticky note picked, the button rubs out, and letting it go mid-line leaves no blank sticky note', () => {
  // Review of #59 (30 Nov 2026): letting go started a new part with the note tool, a "note" made of the pen's path
  // with no words, shown as an empty yellow note. A note is only made in the note box (a tap with the note tool).
  const s = setup({ tool: 'note' });
  s.pen([[260, 2, 0], [300, 2, 50], [340, 2, 100], [400, 1, 200], [450, 1, 300], [520, 1, 400]]);
  assert.deepEqual(s.lines(), [], 'A rubbed out, and nothing added after the button was let go');
});

test('a page change from one part of the line is never undone by the next (the page may not have shown it yet)', () => {
  // The drawing layer reads the page's lines when it last showed them; a part kept mid-line must not be lost.
  let shown = [A];
  let strokes = [A];
  const state = createDrawingEngineState();
  const cfg = { width: 400, height: 600, tool: 'pen', color: '#e56b6f', size: 4, opacity: 1, get strokes() { return shown; }, onChange(next) { strokes = next; } };
  const ev = (y, buttons, t) => ({ pointerId: 5, pointerType: 'pen', pressure: 0.6, buttons, clientX: 200, clientY: y, box: BOX, now: 20000 + t });
  handleDrawingPointerDown(state, ev(100, 1, 0), cfg);
  handleDrawingPointerMove(state, ev(200, 1, 200), cfg);
  handleDrawingPointerMove(state, ev(260, 2, 260), cfg); // the first part (100..200) is kept
  handleDrawingPointerMove(state, ev(300, 2, 300), cfg); // A is crossed
  handleDrawingPointerUp(state, ev(300, 0, 320), cfg); // before the page showed anything new: `shown` is still [A]
  assert.deepEqual(strokes.map((s) => [s.id === 'A' ? 'A' : 'new', s.points[0].y]), [['new', 100]], 'the first part stays and A goes');
});
