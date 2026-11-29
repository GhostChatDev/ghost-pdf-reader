import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documentKey, loadDrawings, saveDrawings } from '../src/lib/storage.ts';
import { strokeSegmentWidth } from '../src/components/DrawingTools.tsx';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); },
    clear() { map.clear(); },
  };
}

test('1) Drawings persist across sessions on the device per file and page (seen in a new tab with the same storage)', () => {
  const sharedLocalStorage = createMemoryStorage();
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  try {
    // Tab 1 at phone size (390x844): draw a stroke on page 1 of a file and close the tab
    globalThis.localStorage = sharedLocalStorage;
    globalThis.sessionStorage = createMemoryStorage();

    const fileBytes = new TextEncoder().encode('Sample PDF file content for PipReader').buffer;
    const contentHash = documentKey(fileBytes);
    const docId = `contract.pdf:${fileBytes.byteLength}:${contentHash}`;
    const page1Key = `${docId}:1`;
    const page2Key = `${docId}:2`;

    const strokeOnPage1 = {
      id: 'stroke-phone-1',
      tool: 'pen',
      color: '#172a26',
      size: 4,
      opacity: 1,
      pointerType: 'pen',
      points: [
        { x: 40, y: 80, pressure: 0.6, pointerType: 'pen' },
        { x: 140, y: 120, pressure: 0.7, pointerType: 'pen' },
      ],
    };

    saveDrawings({ [page1Key]: [strokeOnPage1] });

    // Simulate closing the app (sessionStorage is wiped) and opening in a new tab with the same localStorage
    globalThis.sessionStorage = createMemoryStorage();
    const restoredInNewTab = loadDrawings();

    assert.ok(Array.isArray(restoredInNewTab[page1Key]), 'Page 1 drawing must persist in localStorage across tabs');
    assert.equal(restoredInNewTab[page1Key].length, 1);
    assert.equal(restoredInNewTab[page1Key][0].id, 'stroke-phone-1');
    assert.equal(restoredInNewTab[page2Key], undefined, 'Other pages of the same file do not share page 1 strokes');

    // Also verify App.tsx keys drawings by persistent documentId + page (not ephemeral instanceId)
    const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    assert.match(appSource, /const drawingKey = active \? `\$\{documentId\}:\$\{page\}` : '';/);
    assert.doesNotMatch(appSource, /active\.instanceId\}:\$\{page\}/);
  } finally {
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
  }
});

test('2) Stylus pressure 0.9 produces a thicker pen and pencil line than pressure 0.2, while mouse and finger keep a steady width', () => {
  const penStroke = { tool: 'pen', size: 6, pointerType: 'pen' };
  const pencilStroke = { tool: 'pencil', size: 6, pointerType: 'pen' };

  const lightPointA = { x: 10, y: 10, pressure: 0.2, pointerType: 'pen' };
  const lightPointB = { x: 50, y: 20, pressure: 0.2, pointerType: 'pen' };
  const heavyPointA = { x: 10, y: 40, pressure: 0.9, pointerType: 'pen' };
  const heavyPointB = { x: 50, y: 50, pressure: 0.9, pointerType: 'pen' };

  const penWidthLight = strokeSegmentWidth(penStroke, lightPointA, lightPointB);
  const penWidthHeavy = strokeSegmentWidth(penStroke, heavyPointA, heavyPointB);
  assert.ok(penWidthHeavy > penWidthLight, `Expected pen stroke at 0.9 (${penWidthHeavy}) to be thicker than at 0.2 (${penWidthLight})`);

  const pencilWidthLight = strokeSegmentWidth(pencilStroke, lightPointA, lightPointB);
  const pencilWidthHeavy = strokeSegmentWidth(pencilStroke, heavyPointA, heavyPointB);
  assert.ok(pencilWidthHeavy > pencilWidthLight, `Expected pencil stroke at 0.9 (${pencilWidthHeavy}) to be thicker than at 0.2 (${pencilWidthLight})`);

  // Mouse and finger (touch) keep a steady width regardless of pressure values
  const mouseStroke = { tool: 'pen', size: 6, pointerType: 'mouse' };
  const touchStroke = { tool: 'pen', size: 6, pointerType: 'touch' };
  assert.equal(
    strokeSegmentWidth(mouseStroke, { x: 0, y: 0, pressure: 0.2, pointerType: 'mouse' }, { x: 20, y: 20, pressure: 0.2, pointerType: 'mouse' }),
    6
  );
  assert.equal(
    strokeSegmentWidth(mouseStroke, { x: 0, y: 0, pressure: 0.9, pointerType: 'mouse' }, { x: 20, y: 20, pressure: 0.9, pointerType: 'mouse' }),
    6
  );
  assert.equal(
    strokeSegmentWidth(touchStroke, { x: 0, y: 0, pressure: 0.2, pointerType: 'touch' }, { x: 20, y: 20, pressure: 0.9, pointerType: 'touch' }),
    6
  );
});

test('3) Two-finger pinch with a drawing tool on zooms and scrolls without adding a stroke, and active stylus rejects palm/finger touches', () => {
  const drawingSource = readFileSync(new URL('../src/components/DrawingTools.tsx', import.meta.url), 'utf8');
  const pdfViewerSource = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');
  const textViewerSource = readFileSync(new URL('../src/components/TextViewer.tsx', import.meta.url), 'utf8');
  const cssSource = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

  // Verify two-finger gesture cancels any in-progress draft stroke and triggers onPinchZoom / panContainer
  assert.match(drawingSource, /if \(touchPoints\.current\.size >= 2\)\s*\{\s*isGesture\.current = true;\s*cancelActiveStroke\(\);/);
  assert.match(drawingSource, /onPinchZoom\?\.\(ratio\)/);
  assert.match(drawingSource, /panContainer\(event\.currentTarget, dx, dy\)/);

  // Verify palm rejection ignores touch pointers while stylus is active or within cooldown window
  assert.match(drawingSource, /if \(activeStylusPointers\.current\.size > 0 \|\| now < stylusActiveUntil\.current\)/);

  // Verify PdfViewer and TextViewer wire onPinchZoom to update reader zoom
  assert.match(pdfViewerSource, /onPinchZoom=\{onPinchZoom\}/);
  assert.match(textViewerSource, /onPinchZoom=\{onPinchZoom\}/);

  // Verify active drawing tools disable browser native touch action so pointer events handle 1-finger draw & 2-finger pinch/pan cleanly at phone size
  assert.match(cssSource, /\.drawing-layer:not\(\.tool-select\)\s*\{\s*touch-action:\s*none;\s*\}/);
});
