// PipReader Settings (the owner, 30 Nov 2026: "Put all useful features on settings in pipreader that you can turn on
// and off toggle. Features to draw procreate. Feature to edit files. Canvas. Features to read and listen read era. And
// make 2 fingers move the project or draw 2 finger that must turn on or off on settings, while in draw mode or erase
// mode or paint mode"). Every switch is kept on this device and does something real: the drawing engine, the zoom, the
// reader and read aloud read it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings, SETTINGS_KEY, SETTING_GROUPS } from '../src/lib/settings.ts';
import { createDrawingEngineState, handleDrawingPointerDown, handleDrawingPointerMove, handleDrawingPointerUp, penMemory } from '../src/lib/storage.ts';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('the four groups the owner named, and every setting has a row with plain words', () => {
  assert.deepEqual(SETTING_GROUPS.map((g) => g.title), ['Drawing', 'Canvas and files', 'Reading', 'Listening']);
  const rows = SETTING_GROUPS.flatMap((g) => g.rows.map((r) => r.key));
  assert.deepEqual([...rows].sort(), Object.keys(DEFAULT_SETTINGS).sort(), 'one row for each setting, none missing, none twice');
  for (const g of SETTING_GROUPS) for (const r of g.rows) {
    assert.ok(r.label.length > 3 && r.hint.length > 10, `${r.key} says what it does`);
  }
  assert.ok(rows.includes('twoFingerMove'), 'two fingers: move the page, or draw');
});

test('as it works today unless you change it', () => {
  assert.equal(DEFAULT_SETTINGS.fingerDraws, true);
  assert.equal(DEFAULT_SETTINGS.twoFingerMove, true);
  assert.equal(DEFAULT_SETTINGS.pinchZoom, true);
  assert.equal(DEFAULT_SETTINGS.followPages, true);
  assert.equal(DEFAULT_SETTINGS.pageTone, 'white');
  assert.equal(DEFAULT_SETTINGS.tapEdges, false, 'a new way to turn pages is off until you turn it on');
});

test('kept on this device; anything broken or unknown falls back to the default', () => {
  const store = memory();
  assert.deepEqual(loadSettings(store), DEFAULT_SETTINGS, 'nothing saved yet');
  saveSettings({ ...DEFAULT_SETTINGS, twoFingerMove: false, pageTone: 'sepia' }, store);
  assert.equal(JSON.parse(store.getItem(SETTINGS_KEY)).twoFingerMove, false);
  assert.deepEqual(loadSettings(store), { ...DEFAULT_SETTINGS, twoFingerMove: false, pageTone: 'sepia' });
  assert.deepEqual(parseSettings('{not json'), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings(JSON.stringify({ fingerDraws: 'yes', pageTone: 'purple', bogus: true })), DEFAULT_SETTINGS);
  assert.deepEqual(loadSettings({ getItem() { throw new Error('storage off'); } }), DEFAULT_SETTINGS);
});

// ---- The drawing engine reads them ----
const BOX = { left: 0, top: 0, width: 400, height: 600 };
function pad(settings = {}, start = []) {
  let strokes = start;
  let undos = 0;
  const state = createDrawingEngineState();
  const cfg = { width: 400, height: 600, tool: 'pen', color: '#000', size: 4, opacity: 1, ...settings, get strokes() { return strokes; }, onChange(next) { strokes = next; }, onUndo() { undos += 1; } };
  const e = (o) => ({ pressure: 0.6, box: BOX, ...o });
  const down = (id, type, x, y, now, extra = {}) => handleDrawingPointerDown(state, e({ pointerId: id, pointerType: type, clientX: x, clientY: y, now, ...extra }), cfg);
  const move = (id, type, x, y, now, extra = {}) => handleDrawingPointerMove(state, e({ pointerId: id, pointerType: type, clientX: x, clientY: y, now, ...extra }), cfg);
  const up = (id, type, x, y, now, extra = {}) => handleDrawingPointerUp(state, e({ pointerId: id, pointerType: type, clientX: x, clientY: y, now, ...extra }), cfg);
  const line = (id, type, a, b, now = 1000, extra = {}) => { down(id, type, a[0], a[1], now, extra); const m = move(id, type, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, now + 10, extra); move(id, type, b[0], b[1], now + 20, extra); up(id, type, b[0], b[1], now + 30, extra); return m; };
  return { state, down, move, up, line, strokes: () => strokes, undos: () => undos };
}
test.beforeEach(() => { penMemory.seen = false; });

test('"Draw with a finger" off: a finger moves the page and never draws; the pen still draws', () => {
  const p = pad({ fingerDraws: false });
  const moved = p.line(1, 'touch', [100, 400], [100, 300]);
  assert.equal(p.strokes().length, 0, 'no mark');
  assert.ok(moved.scroll && moved.scroll.dy < 0, 'the finger moved the page');
  p.line(2, 'pen', [50, 50], [200, 50], 3000);
  assert.equal(p.strokes().length, 1);
});

test('"Only the pen after a pen touches" off: a finger still draws after the pen', () => {
  const p = pad({ penOnlyAfterPen: false });
  p.line(1, 'pen', [50, 50], [200, 50], 1000);
  p.line(2, 'touch', [50, 300], [200, 300], 9000);
  assert.equal(p.strokes().length, 2, 'the finger drew');
  const on = pad();
  on.line(1, 'pen', [50, 50], [200, 50], 1000);
  on.line(2, 'touch', [50, 300], [200, 300], 9000);
  assert.equal(on.strokes().length, 1, 'on (the default): the finger moves the page, as before');
});

test('"Two fingers move the page" off: in draw, erase or paint mode two fingers draw two lines', () => {
  const p = pad({ twoFingerMove: false });
  p.down(1, 'touch', 50, 100, 1000);
  p.down(2, 'touch', 300, 100, 1005);
  for (let i = 1; i <= 4; i += 1) { p.move(1, 'touch', 50, 100 + i * 30, 1000 + i * 16); p.move(2, 'touch', 300, 100 + i * 30, 1005 + i * 16); }
  p.up(1, 'touch', 50, 220, 1100);
  p.up(2, 'touch', 300, 220, 1105);
  assert.equal(p.strokes().length, 2, 'one line for each finger');
  assert.ok(p.strokes().every((s) => s.points.length >= 4));
  const on = pad();
  on.down(1, 'touch', 50, 100, 1000);
  on.down(2, 'touch', 300, 100, 1005);
  for (let i = 1; i <= 4; i += 1) { on.move(1, 'touch', 50, 100 + i * 30, 1000 + i * 16); on.move(2, 'touch', 300, 100 + i * 30, 1005 + i * 16); }
  on.up(1, 'touch', 50, 220, 1100);
  on.up(2, 'touch', 300, 220, 1105);
  assert.equal(on.strokes().length, 0, 'on (the default): two fingers move the page and leave no mark');
});

test('two fingers off, eraser: both fingers rub out', () => {
  const p = pad({ twoFingerMove: false });
  p.line(1, 'touch', [50, 100], [50, 300]);
  p.line(2, 'touch', [300, 100], [300, 300], 2000);
  assert.equal(p.strokes().length, 2);
  const e = pad({ twoFingerMove: false, tool: 'eraser' }, p.strokes());
  e.down(1, 'touch', 50, 150, 4000);
  e.down(2, 'touch', 300, 150, 4005);
  e.move(1, 'touch', 50, 200, 4020);
  e.move(2, 'touch', 300, 200, 4025);
  e.up(1, 'touch', 50, 200, 4040);
  e.up(2, 'touch', 300, 200, 4045);
  assert.equal(e.strokes().length, 0, 'each finger rubbed out its line');
});

test('a two-finger tap undoes, like Procreate (and can be turned off)', () => {
  const p = pad();
  p.down(1, 'touch', 100, 100, 1000);
  p.down(2, 'touch', 200, 100, 1010);
  p.up(1, 'touch', 100, 100, 1120);
  p.up(2, 'touch', 200, 100, 1130);
  assert.equal(p.undos(), 1, 'a quick tap of two fingers');
  p.down(1, 'touch', 100, 100, 3000);
  p.down(2, 'touch', 200, 100, 3010);
  p.move(1, 'touch', 100, 180, 3050);
  p.up(1, 'touch', 100, 180, 3120);
  p.up(2, 'touch', 200, 100, 3130);
  assert.equal(p.undos(), 1, 'fingers that moved were a pan, not a tap');
  p.down(1, 'touch', 100, 100, 5000);
  p.down(2, 'touch', 200, 100, 5010);
  p.up(1, 'touch', 100, 100, 5600);
  p.up(2, 'touch', 200, 100, 5610);
  assert.equal(p.undos(), 1, 'held too long: not a tap');
  const off = pad({ twoFingerUndo: false });
  off.down(1, 'touch', 100, 100, 1000);
  off.down(2, 'touch', 200, 100, 1010);
  off.up(1, 'touch', 100, 100, 1120);
  off.up(2, 'touch', 200, 100, 1130);
  assert.equal(off.undos(), 0);
});

test('"Pen pressure" off: the pen draws one even width', () => {
  const p = pad({ pressure: false });
  p.line(1, 'pen', [50, 50], [200, 50], 1000, { pressure: 0.95 });
  assert.ok(p.strokes()[0].points.every((pt) => pt.pressure === 0.5));
  const on = pad();
  on.line(1, 'pen', [50, 50], [200, 50], 1000, { pressure: 0.95 });
  assert.ok(on.strokes()[0].points.every((pt) => pt.pressure === 0.95));
});

test('"Side button erases" off: holding the S Pen button keeps drawing', () => {
  const p = pad({ sideButtonErases: false });
  p.line(1, 'pen', [50, 50], [200, 50]);
  p.line(2, 'pen', [120, 40], [130, 60], 3000, { buttons: 2 });
  assert.equal(p.strokes().length, 2, 'drew a second line instead of erasing');
});

// ---- The rest of the app reads them ----
test('the zoom, the reader and read aloud read the settings', () => {
  const app = read('src/App.tsx');
  assert.match(app, /SettingsPanel/, 'a Settings page');
  assert.match(app, /settings\.editTools/, 'editing tools can be hidden');
  assert.match(app, /settings\.fitOnOpen/);
  assert.match(app, /settings\.resumeLastPage/);
  assert.match(app, /settings\.tapEdges/);
  assert.match(app, /tone-\$\{settings\.pageTone\}/);
  assert.match(app, /useKeepAwake\(/);
  const pinch = read('src/components/usePinchZoom.ts');
  assert.match(pinch, /pinchZoom/, 'pinch zoom can be turned off');
  assert.match(pinch, /twoFingerMove/, 'two fingers leave the page alone while drawing when that is off');
  const bar = read('src/components/ReadAloudBar.tsx');
  assert.match(bar, /followPages/);
  assert.match(bar, /showSentence/);
});
