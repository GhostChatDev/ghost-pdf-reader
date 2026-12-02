// Undo and redo from the keyboard (the owner, 1 Dec 2026: "make keyboard support like copy and paste, undo and redo").
// Cmd+Z (Mac, iPad keyboard) or Ctrl+Z (Windows, Android) undoes the last drawing; Cmd+Shift+Z, Ctrl+Shift+Z and Ctrl+Y
// redo it. Text boxes keep their own undo: App.tsx asks this helper only after its typing guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { undoRedoKey } from '../src/lib/keys.ts';

const key = (k, mods = {}) => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

test('Cmd+Z and Ctrl+Z undo', () => {
  assert.equal(undoRedoKey(key('z', { metaKey: true })), 'undo');
  assert.equal(undoRedoKey(key('z', { ctrlKey: true })), 'undo');
});

test('Cmd+Shift+Z, Ctrl+Shift+Z and Ctrl+Y redo', () => {
  assert.equal(undoRedoKey(key('Z', { metaKey: true, shiftKey: true })), 'redo', 'Shift makes the key a capital Z');
  assert.equal(undoRedoKey(key('z', { ctrlKey: true, shiftKey: true })), 'redo');
  assert.equal(undoRedoKey(key('y', { ctrlKey: true })), 'redo');
});

test('other keys and plain letters do nothing', () => {
  assert.equal(undoRedoKey(key('z')), '', 'z alone is typing, not undo');
  assert.equal(undoRedoKey(key('z', { metaKey: true, altKey: true })), '', 'Alt changes the meaning');
  assert.equal(undoRedoKey(key('c', { metaKey: true })), '');
  assert.equal(undoRedoKey(key('y', { ctrlKey: true, shiftKey: true })), '');
});

test('the reader calls it after the typing guard, through refs so it never undoes on a stale page', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const guard = app.indexOf("target.tagName === 'INPUT'");
  const call = app.indexOf('undoRedoKey(event)');
  assert.ok(guard > 0 && call > guard, 'the keys are handled only when not typing in a text box');
  assert.match(app, /undoRef\.current\s*=\s*undoDrawing/);
  assert.match(app, /redoRef\.current\s*=\s*redoDrawing/);
});

test('the keys work only where the Undo and Redo buttons are, and a redo stays on its own page', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /if \(edit && active\?\.kind === 'pdf' && drawOpen && settings\.editTools\)/, 'just reading, Cmd+Z never erases a drawing');
  assert.match(app, /useEffect\(\(\) => \{ setRedoStack\(\[\]\); \}, \[drawingKey\]\)/, 'a new page or file starts with nothing to redo');
});
