import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// A tiny in-memory localStorage, so the store runs the same code the browser runs.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};
const lib = await import('../src/lib/annotations.ts');

const base = { page: 2, color: '#FFD84D', rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.02 }], text: 'hello', note: '', x: 0, y: 0 };

test('highlights and notes survive a reload, per file', () => {
  const highlight = { ...base, id: 'h1', kind: 'highlight', created: 1 };
  const note = { ...base, id: 'n1', kind: 'note', rects: [], text: '', note: 'check this', x: 0.5, y: 0.5, page: 3, created: 2 };
  lib.saveAnnotations('file-a', [highlight, note]);
  const back = lib.loadAnnotations('file-a'); // a "reload" reads from storage only
  assert.equal(back.length, 2);
  assert.equal(back.find((a) => a.kind === 'highlight').text, 'hello');
  assert.equal(back.find((a) => a.kind === 'note').note, 'check this');
  assert.deepEqual(lib.loadAnnotations('file-b'), []); // other files stay separate
});

test('broken or foreign storage never crashes the reader', () => {
  store.set('pipreader:annotations:bad', '{not json');
  assert.deepEqual(lib.loadAnnotations('bad'), []);
  store.set('pipreader:annotations:odd', JSON.stringify([{ id: 1 }, null, 'x']));
  assert.deepEqual(lib.loadAnnotations('odd'), []);
});

test('selection boxes become page fractions', () => {
  const range = { getClientRects: () => [{ left: 150, top: 120, right: 250, bottom: 140, width: 100, height: 20 }, { left: 0, top: 0, right: 1, bottom: 1, width: 1, height: 1 }] };
  const rects = lib.rectsFromRange(range, { left: 100, top: 100, width: 500, height: 1000 });
  assert.equal(rects.length, 1);
  assert.ok(Math.abs(rects[0].x - 0.1) < 1e-9 && Math.abs(rects[0].y - 0.02) < 1e-9);
});

test('the reader is wired to the annotation feature and keeps data on the device', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const viewer = readFileSync('src/components/PdfViewer.tsx', 'utf8');
  assert.match(app, /useAnnotations\(documentId\)/);
  assert.match(app, /<AnnotationPanel[^>]*onJump=\{jumpTo\}/);
  assert.match(app, /function jumpTo[\s\S]*goToPage\(a\.page\)/);
  assert.match(viewer, /<AnnotationLayer/);
  assert.doesNotMatch(readFileSync('src/lib/annotations.ts', 'utf8'), /fetch\(|XMLHttpRequest|sendBeacon/);
});
