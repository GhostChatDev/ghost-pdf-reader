// The owner, 30 Nov 2026, on the Android phone (PipReader in Ghost Chat's app): "When i chose that brush" and a box
// "The page at https://reader.ghostchat.tech says: Sticky note text:" popped up. Pen, Pencil and Sticky note all wore
// the same brush icon (Marker and Highlighter shared one too), so the 6th "brush" was the sticky note, and the note
// asked with the browser's own prompt. Now: every tool has its own icon and a visible name, and the note is asked in
// PipReader's own small box. Nothing in drawing uses the browser's prompt or confirm boxes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as storage from '../src/lib/storage.ts';

const { createDrawingEngineState, handleDrawingPointerDown, handleDrawingPointerUp } = storage;
const BOX = { left: 0, top: 0, width: 400, height: 600 };
const tools = readFileSync('src/components/DrawingTools.tsx', 'utf8');
const app = readFileSync('src/App.tsx', 'utf8');

function noteTap({ askNote } = {}) {
  let changes = 0;
  const state = createDrawingEngineState();
  const cfg = { width: 400, height: 600, tool: 'note', color: '#172a26', size: 4, opacity: 1, strokes: [], onChange() { changes += 1; }, ...(askNote ? { askNote } : {}) };
  const ev = { pointerId: 1, pointerType: 'touch', pressure: 0.5, clientX: 100, clientY: 150, box: BOX, now: 1000 };
  handleDrawingPointerDown(state, ev, cfg);
  handleDrawingPointerUp(state, { ...ev, now: 1080 }, cfg);
  return { changes: () => changes };
}

test('the sticky note never asks with the browser prompt (in the Android app it said "The page at ... says")', () => {
  const before = globalThis.window;
  globalThis.window = { prompt() { throw new Error('window.prompt was called'); } };
  try {
    let at = null;
    const tap = noteTap({ askNote: (p) => { at = p; } });
    assert.ok(at, 'PipReader\'s own note box is asked to open');
    assert.deepEqual([at.x, at.y], [100, 150], 'where the page was tapped, in page units');
    assert.equal(tap.changes(), 0, 'nothing is added until the note is written');
    noteTap(); // no note box wired: still never the browser prompt
  } finally {
    if (before === undefined) delete globalThis.window; else globalThis.window = before;
  }
});

test('a note is made from its text, and a blank or cancelled note leaves nothing', () => {
  assert.equal(typeof storage.noteStroke, 'function');
  const at = { x: 100, y: 150, pressure: 0.5, pointerType: 'touch' };
  const look = { color: '#e56b6f', size: 6, opacity: 0.9 };
  assert.equal(storage.noteStroke(at, '', look), null);
  assert.equal(storage.noteStroke(at, '   ', look), null);
  const note = storage.noteStroke(at, '  Buy milk  ', look);
  assert.equal(note.tool, 'note');
  assert.equal(note.noteText, 'Buy milk');
  assert.equal(note.unit, 'page');
  assert.equal(note.color, '#e56b6f');
  assert.deepEqual(note.points, [at]);
});

test('every drawing tool has its own icon and a name you can see', () => {
  const list = tools.match(/const tools = \[(.*?)\];/s)?.[1] ?? '';
  const entries = [...list.matchAll(/id: '(\w+)' as const, label: '([^']+)', short: '([^']+)', Icon: (\w+)/g)].map((m) => ({ id: m[1], label: m[2], short: m[3], icon: m[4] }));
  assert.deepEqual(entries.map((t) => t.id), ['select', 'pick', 'pen', 'pencil', 'marker', 'highlighter', 'note', 'eraser']);
  assert.equal(new Set(entries.map((t) => t.icon)).size, entries.length, `one icon per tool: ${entries.map((t) => `${t.id}=${t.icon}`).join(', ')}`);
  assert.equal(entries.find((t) => t.id === 'note').icon, 'StickyNote');
  assert.equal(entries.find((t) => t.id === 'pen').icon === 'Brush', false, 'the pen is not a brush');
  assert.match(tools, /<span className="tool-name">\{short\}<\/span>/, 'each tool button shows its name under the icon');
  assert.match(tools, /<span className="tool-name">Brushes<\/span>/, 'and More brushes says Brushes');
});

test('the note box: a text box, Add and Cancel, Enter adds, Escape cancels, on top of the page', () => {
  const sheet = tools.match(/function NoteSheet[\s\S]*?\n}\n/)?.[0] ?? '';
  assert.ok(sheet, 'a NoteSheet in DrawingTools.tsx');
  assert.match(sheet, /createPortal\(/, 'drawn over everything (a portal), not inside the zoomed page');
  assert.match(sheet, /role="dialog"/);
  assert.match(sheet, /<form [^>]*onSubmit=/, 'Enter in the text box adds (the form submits)');
  assert.match(sheet, /event\.key === 'Escape'/, 'Escape cancels');
  assert.match(sheet, />Cancel</);
  assert.match(sheet, />Add</);
  assert.match(sheet, /autoFocus/);
  assert.match(tools, /askNote: setNoteAt/, 'the drawing layer opens it where the page was tapped');
});

test('no browser prompt or confirm boxes in drawing: sticky note, layer name, delete layer, clear page', () => {
  const engine = readFileSync('src/lib/storage.ts', 'utf8');
  assert.doesNotMatch(engine, /window\.(prompt|confirm|alert)/);
  assert.doesNotMatch(tools, /window\.(prompt|confirm|alert)/);
  const deleteLayer = app.match(/function deleteLayer[\s\S]*?\n  }\n/)?.[0] ?? '';
  assert.ok(deleteLayer);
  assert.doesNotMatch(deleteLayer, /window\.confirm/, 'Delete layer asks in the Layers panel');
  assert.doesNotMatch(app, /onClear=\{\(\) => \{ if \(window\.confirm/, 'Clear page drawing asks in the toolbar');
});
