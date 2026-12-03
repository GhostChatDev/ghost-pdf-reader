// Copy and paste (the owner, 1 Dec 2026: "make keyboard support like copy and paste, undo and redo"). With Pick, select
// drawings, notes and pictures, then Cmd/Ctrl+C and Cmd/Ctrl+V: the copy lands a little lower and to the right, on this
// page or any other, and one Undo takes the whole paste back. Selected page text copies as plain text, line by line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { copyPicked, pasteClip } from '../src/lib/clipboard.ts';
import { lastRun } from '../src/lib/storage.ts';
// What the Undo and Redo buttons do with it (App.tsx: undoDrawing, redoDrawing).
const undoStrokes = (strokes, redo) => { const n = lastRun(strokes); return { strokes: strokes.slice(0, -n), redo: [...redo, ...strokes.slice(-n).reverse()] }; };
const redoStrokes = (strokes, redo) => { const n = lastRun(redo); return { strokes: [...strokes, ...redo.slice(-n).reverse()], redo: redo.slice(0, -n) }; };
import { joinTextParts } from '../src/lib/copy-text.ts';

const line = (id, points, extra = {}) => ({ id, tool: 'pen', color: '#000', size: 4, opacity: 1, points: points.map(([x, y]) => ({ x, y, pressure: 0.5 })), unit: 'page', ...extra });
const note = (id, x, y) => ({ id, tool: 'note', color: '#000', size: 4, opacity: 1, points: [{ x, y, pressure: 0.5 }], noteText: 'Look here', unit: 'page' });
const layers = { layers: [{ id: 'base', name: 'Layer 1', visible: true }, { id: 'pic', name: 'Cat', visible: true, photo: { id: 'p1', width: 300, height: 200 } }], active: 'base' };
let n = 0;
const makeId = () => `new${++n}`;

test('copy then paste adds the same drawings and notes, shifted, with new ids; the originals stay', () => {
  const strokes = [line('a', [[100, 100], [200, 120]]), note('n', 50, 60), line('other', [[5, 5], [6, 6]])];
  const clip = copyPicked(strokes, layers, { strokes: ['a', 'n'], photos: [] });
  const first = pasteClip(strokes, layers, clip, makeId);
  assert.equal(first.strokes.length, 5, 'two more');
  assert.deepEqual(first.strokes.slice(0, 3), strokes, 'the originals are untouched');
  const [a, nn] = first.strokes.slice(3);
  assert.notEqual(a.id, 'a'); assert.notEqual(nn.id, 'n');
  assert.deepEqual(a.points.map((p) => [p.x, p.y]), [[116, 116], [216, 136]], 'shifted down and right');
  assert.equal(nn.noteText, 'Look here');
  assert.deepEqual(first.picked.strokes, [a.id, nn.id], 'the pasted copy is what is selected next');
  // Paste again: it does not land on top of the first copy.
  const second = pasteClip(first.strokes, layers, first.clip, makeId);
  assert.deepEqual(second.strokes[5].points[0], { x: 132, y: 132, pressure: 0.5 });
});

test('a paste goes onto the page you are on, on its active layer', () => {
  const clip = copyPicked([line('a', [[1, 1], [2, 2]], { layer: 'pic' })], layers, { strokes: ['a'], photos: [] });
  const other = { layers: [{ id: 'base', name: 'Layer 1', visible: true }, { id: 'top', name: 'Layer 2', visible: true }], active: 'top' };
  const out = pasteClip([], other, clip, makeId);
  assert.equal(out.strokes[0].layer, 'top');
});

test('a copied picture pastes as a new picture layer with its own stored copy', () => {
  const clip = copyPicked([], layers, { strokes: [], photos: ['pic'] });
  const out = pasteClip([], layers, clip, makeId);
  assert.equal(out.layers.layers.length, 3);
  const added = out.layers.layers[2];
  assert.equal(added.name, 'Cat copy');
  assert.deepEqual({ w: added.photo.width, h: added.photo.height }, { w: 300, h: 200 });
  assert.notEqual(added.photo.id, 'p1', 'its own picture, so deleting one never breaks the other');
  assert.deepEqual(out.photos, [{ from: 'p1', to: added.photo.id }]);
  assert.deepEqual(out.picked.photos, [added.id]);
});

test('one Undo takes the whole paste back, and Redo brings it back', () => {
  const strokes = [line('a', [[1, 1], [2, 2]]), line('b', [[3, 3], [4, 4]]), note('n', 9, 9)];
  const pasted = pasteClip(strokes, layers, copyPicked(strokes, layers, { strokes: ['a', 'b', 'n'], photos: [] }), makeId).strokes;
  const undone = undoStrokes(pasted, []);
  assert.deepEqual(undone.strokes, strokes, 'all three pasted things are gone in one step');
  const redone = redoStrokes(undone.strokes, undone.redo);
  assert.deepEqual(redone.strokes, pasted, 'and come back in one step, in order');
  assert.deepEqual(redone.redo, []);
  // A line drawn by hand still goes back on its own.
  assert.deepEqual(undoStrokes(strokes, []).strokes, strokes.slice(0, 2));
});

test('copying page text gives the selected words, a line break between lines, never glued together', () => {
  // What the browser copied before: "pter 1This page has real w" (two lines glued into one word).
  const parts = [{ text: 'pter 1', top: 82 }, { text: '', top: 82 }, { text: 'This page has', top: 122 }, { text: 'real w', top: 122 }];
  assert.equal(joinTextParts(parts), 'pter 1\nThis page has real w');
  assert.equal(joinTextParts([{ text: 'one ', top: 10 }, { text: ' two', top: 10.5 }]), 'one two');
  // Where the pieces' places are not known (all at one spot), pdf.js's empty end-of-line piece still marks the line end.
  assert.equal(joinTextParts([{ text: 'Chapter 1', top: 0 }, { text: '', top: 0 }, { text: 'This page', top: 0 }]), 'Chapter 1\nThis page');
});

test('the keys: Cmd/Ctrl+C and V with Pick, never while typing in a box; page text copies through its own handler', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /const n = lastRun\(strokes\);\n    setRedoStack\(\(current\) => \[\.\.\.current, \.\.\.strokes\.slice\(-n\)\.reverse\(\)\]\);\n    setDrawings\(savePageDrawings\(drawingKey, strokes\.slice\(0, -n\)\)\);/, 'Undo uses it');
  assert.match(app, /const n = lastRun\(redoStack\);\n    setDrawings\(savePageDrawings\(drawingKey, \[\.\.\.strokes, \.\.\.redoStack\.slice\(-n\)\.reverse\(\)\]\)\);/, 'Redo uses it');
  const pick = readFileSync(new URL('../src/components/PickLayer.tsx', import.meta.url), 'utf8');
  assert.match(pick, /\(event\.metaKey \|\| event\.ctrlKey\) && key === 'c'/);
  assert.match(pick, /\(event\.metaKey \|\| event\.ctrlKey\) && key === 'v'/);
  assert.match(pick, /target\.tagName === 'INPUT'/, 'never while typing in a box');
  const viewer = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');
  assert.match(viewer, /import\('\.\.\/lib\/copy-text'\)\.then\(\(m\) => \{ m\.watchCopy\(\); onSelect\(m\.selectedPageText\(\)/, 'loaded when text is selected; the Copy selection button and Ask Pip get the same clean text');
  assert.match(readFileSync(new URL('../src/lib/copy-text.ts', import.meta.url), 'utf8'), /querySelectorAll\('\.pdf-text'\)\)/, 'every page shown: a selection across two pages copies both (tests/browser/copy-across-pages.mjs)');
  const copyText = readFileSync(new URL('../src/lib/copy-text.ts', import.meta.url), 'utf8');
  assert.match(copyText, /addEventListener\('copy'/);
});
