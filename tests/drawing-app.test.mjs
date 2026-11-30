import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createDrawingEngineState,
  documentKey,
  handleDrawingPointerDown,
  handleDrawingPointerMove,
  handleDrawingPointerUp,
  loadDrawings,
  penMemory,
  savePageDrawings,
  strokeSegmentWidth,
} from '../src/lib/storage.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); },
    clear() { map.clear(); },
  };
}

const PHONE_BOX = { left: 0, top: 0, width: 390, height: 844 };

test('1) Phone-size (390x844) drawing stroke persists in storage across tabs per file and page', () => {
  const sharedLocalStorage = createMemoryStorage();
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  try {
    // Tab 1 at phone size (390x844): draw a stroke on page 1 using the real pointer engine
    globalThis.localStorage = sharedLocalStorage;
    globalThis.sessionStorage = createMemoryStorage();

    const fileBytes = new TextEncoder().encode('Sample PDF file content for PipReader').buffer;
    const contentHash = documentKey(fileBytes);
    const docId = `contract.pdf:${fileBytes.byteLength}:${contentHash}`;
    const page1Key = `${docId}:1`;
    const page2Key = `${docId}:2`;

    let page1Strokes = [];
    const engine = createDrawingEngineState();
    const cfg = {
      width: PHONE_BOX.width,
      height: PHONE_BOX.height,
      tool: 'pen',
      color: '#172a26',
      size: 4,
      opacity: 1,
      strokes: page1Strokes,
      onChange(next) {
        page1Strokes = next;
        savePageDrawings(page1Key, next);
      },
    };

    handleDrawingPointerDown(engine, { pointerId: 1, pointerType: 'touch', pressure: 0.5, clientX: 40, clientY: 80, box: PHONE_BOX, now: 1000 }, cfg);
    handleDrawingPointerMove(engine, { pointerId: 1, pointerType: 'touch', pressure: 0.5, clientX: 160, clientY: 140, box: PHONE_BOX, now: 1016 }, cfg);
    handleDrawingPointerUp(engine, { pointerId: 1, pointerType: 'touch', pressure: 0.5, clientX: 160, clientY: 140, box: PHONE_BOX, now: 1032 }, cfg);

    assert.equal(page1Strokes.length, 1, 'Drawing with 1 finger at phone size adds 1 stroke');

    // Tab 2 opens the same storage and adds a stroke on page 2 without clobbering page 1
    globalThis.sessionStorage = createMemoryStorage();
    const tab2Loaded = loadDrawings();
    assert.equal(tab2Loaded[page1Key]?.length, 1, 'New tab sees page 1 stroke from shared device storage');
    assert.deepEqual(tab2Loaded[page1Key][0].points.map((p) => ({ x: p.x, y: p.y })), [
      { x: 40, y: 80 },
      { x: 160, y: 140 },
    ]);

    savePageDrawings(page2Key, [{ ...page1Strokes[0], id: 'page-2-stroke' }]);
    const afterBothTabs = loadDrawings();
    assert.equal(afterBothTabs[page1Key]?.length, 1, 'Saving page 2 in another tab preserves page 1 drawings');
    assert.equal(afterBothTabs[page2Key]?.length, 1, 'Page 2 has its own saved drawing');
  } finally {
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
  }
});

test('2) Drawing two strokes with stylus pressure 0.2 and 0.9 makes the second stroke thicker; mouse and finger stay steady', () => {
  const strokes = [];
  const engine = createDrawingEngineState();
  const makeCfg = (tool = 'pen') => ({
    width: PHONE_BOX.width,
    height: PHONE_BOX.height,
    tool,
    color: '#172a26',
    size: 6,
    opacity: 1,
    get strokes() { return strokes; },
    onChange(next) {
      strokes.length = 0;
      strokes.push(...next);
    },
  });

  // Stroke 1: stylus pressure 0.2
  const penCfg = makeCfg('pen');
  handleDrawingPointerDown(engine, { pointerId: 10, pointerType: 'pen', pressure: 0.2, clientX: 30, clientY: 100, box: PHONE_BOX, now: 2000 }, penCfg);
  handleDrawingPointerMove(engine, { pointerId: 10, pointerType: 'pen', pressure: 0.2, clientX: 180, clientY: 100, box: PHONE_BOX, now: 2020 }, penCfg);
  handleDrawingPointerUp(engine, { pointerId: 10, pointerType: 'pen', pressure: 0.2, clientX: 180, clientY: 100, box: PHONE_BOX, now: 2040 }, penCfg);

  // Stroke 2: stylus pressure 0.9
  handleDrawingPointerDown(engine, { pointerId: 11, pointerType: 'pen', pressure: 0.9, clientX: 30, clientY: 150, box: PHONE_BOX, now: 2100 }, penCfg);
  handleDrawingPointerMove(engine, { pointerId: 11, pointerType: 'pen', pressure: 0.9, clientX: 180, clientY: 150, box: PHONE_BOX, now: 2120 }, penCfg);
  handleDrawingPointerUp(engine, { pointerId: 11, pointerType: 'pen', pressure: 0.9, clientX: 180, clientY: 150, box: PHONE_BOX, now: 2140 }, penCfg);

  assert.equal(strokes.length, 2);
  const widthAt02 = strokeSegmentWidth(strokes[0], strokes[0].points[0], strokes[0].points[1]);
  const widthAt09 = strokeSegmentWidth(strokes[1], strokes[1].points[0], strokes[1].points[1]);
  assert.ok(widthAt09 > widthAt02, `Second stylus stroke at 0.9 (${widthAt09}) must be thicker than first at 0.2 (${widthAt02})`);

  // Also check pencil at 0.2 vs 0.9
  const pencilLight = strokeSegmentWidth({ tool: 'pencil', size: 6, pointerType: 'pen' }, { x: 0, y: 0, pressure: 0.2, pointerType: 'pen' }, { x: 20, y: 20, pressure: 0.2, pointerType: 'pen' });
  const pencilHeavy = strokeSegmentWidth({ tool: 'pencil', size: 6, pointerType: 'pen' }, { x: 0, y: 0, pressure: 0.9, pointerType: 'pen' }, { x: 20, y: 20, pressure: 0.9, pointerType: 'pen' });
  assert.ok(pencilHeavy > pencilLight, 'Pencil stroke at 0.9 must be thicker than at 0.2');

  // Mouse and finger keep a steady width regardless of pressure
  assert.equal(
    strokeSegmentWidth({ tool: 'pen', size: 6, pointerType: 'mouse' }, { x: 0, y: 0, pressure: 0.2, pointerType: 'mouse' }, { x: 20, y: 20, pressure: 0.9, pointerType: 'mouse' }),
    6
  );
  assert.equal(
    strokeSegmentWidth({ tool: 'pen', size: 6, pointerType: 'touch' }, { x: 0, y: 0, pressure: 0.2, pointerType: 'touch' }, { x: 20, y: 20, pressure: 0.9, pointerType: 'touch' }),
    6
  );
});

test('3) Two-finger pinch with the pen on zooms and scrolls without adding a stroke, and stylus rejects palm/finger touches', () => {
  penMemory.seen = false; // a new visit: no pen has touched the page yet (test 2 used one), so a finger still draws
  let strokes = [];
  let zoomScale = 1;
  const panDeltas = [];
  const engine = createDrawingEngineState();
  const cfg = {
    width: PHONE_BOX.width,
    height: PHONE_BOX.height,
    tool: 'pen',
    color: '#172a26',
    size: 4,
    opacity: 1,
    get strokes() { return strokes; },
    onChange(next) { strokes = next; },
    onPinchZoom(ratio) { zoomScale = Number((zoomScale * ratio).toFixed(3)); },
    onTwoFingerPan(dx, dy) { panDeltas.push({ dx, dy }); },
  };

  // Finger 1 touches down (starts draft), then Finger 2 touches down -> cancels draft and enters pinch/pan gesture
  handleDrawingPointerDown(engine, { pointerId: 1, pointerType: 'touch', pressure: 0.5, clientX: 100, clientY: 300, box: PHONE_BOX, now: 3000 }, cfg);
  assert.ok(engine.draft !== null, 'Single finger starts a draft before second finger lands');

  handleDrawingPointerDown(engine, { pointerId: 2, pointerType: 'touch', pressure: 0.5, clientX: 200, clientY: 300, box: PHONE_BOX, now: 3010 }, cfg);
  assert.equal(engine.draft, null, 'Second finger immediately cancels in-progress draft stroke');

  // Pinch outward (distance 100 -> 180) and pan downward (+30px)
  handleDrawingPointerMove(engine, { pointerId: 1, pointerType: 'touch', pressure: 0.5, clientX: 60, clientY: 330, box: PHONE_BOX, now: 3030 }, cfg);
  handleDrawingPointerMove(engine, { pointerId: 2, pointerType: 'touch', pressure: 0.5, clientX: 240, clientY: 330, box: PHONE_BOX, now: 3035 }, cfg);

  handleDrawingPointerUp(engine, { pointerId: 1, pointerType: 'touch', pressure: 0.5, clientX: 60, clientY: 330, box: PHONE_BOX, now: 3050 }, cfg);
  handleDrawingPointerUp(engine, { pointerId: 2, pointerType: 'touch', pressure: 0.5, clientX: 240, clientY: 330, box: PHONE_BOX, now: 3060 }, cfg);

  assert.equal(strokes.length, 0, 'Two-finger pinch and scroll with pen on must add zero strokes');
  assert.ok(zoomScale > 1, `Two-finger pinch outward must increase zoom (got ${zoomScale})`);
  assert.ok(panDeltas.length > 0, 'Two-finger drag must scroll/pan');

  // Stylus palm rejection: while stylus is drawing (or within cooldown), a resting palm/finger touch does not draw or cancel the stylus stroke
  handleDrawingPointerDown(engine, { pointerId: 20, pointerType: 'pen', pressure: 0.7, clientX: 50, clientY: 200, box: PHONE_BOX, now: 4000 }, cfg);
  handleDrawingPointerMove(engine, { pointerId: 20, pointerType: 'pen', pressure: 0.7, clientX: 90, clientY: 220, box: PHONE_BOX, now: 4010 }, cfg);

  // Resting palm touches screen while stylus is down
  handleDrawingPointerDown(engine, { pointerId: 21, pointerType: 'touch', pressure: 0.5, clientX: 280, clientY: 500, box: PHONE_BOX, now: 4015 }, cfg);
  handleDrawingPointerMove(engine, { pointerId: 21, pointerType: 'touch', pressure: 0.5, clientX: 310, clientY: 520, box: PHONE_BOX, now: 4020 }, cfg);
  handleDrawingPointerUp(engine, { pointerId: 21, pointerType: 'touch', pressure: 0.5, clientX: 310, clientY: 520, box: PHONE_BOX, now: 4025 }, cfg);

  // Stylus finishes stroke
  handleDrawingPointerUp(engine, { pointerId: 20, pointerType: 'pen', pressure: 0.7, clientX: 90, clientY: 220, box: PHONE_BOX, now: 4030 }, cfg);
  assert.equal(strokes.length, 1, 'Only the stylus stroke is committed; palm touch is ignored');
  assert.equal(strokes[0].pointerType, 'pen');

  // Finger touch immediately after stylus lift (within 800ms cooldown) is also rejected
  handleDrawingPointerDown(engine, { pointerId: 22, pointerType: 'touch', pressure: 0.5, clientX: 120, clientY: 260, box: PHONE_BOX, now: 4200 }, cfg);
  handleDrawingPointerMove(engine, { pointerId: 22, pointerType: 'touch', pressure: 0.5, clientX: 180, clientY: 290, box: PHONE_BOX, now: 4220 }, cfg);
  handleDrawingPointerUp(engine, { pointerId: 22, pointerType: 'touch', pressure: 0.5, clientX: 180, clientY: 290, box: PHONE_BOX, now: 4240 }, cfg);
  assert.equal(strokes.length, 1, 'Palm/finger touch during stylus cooldown adds no stroke');

  // Verify PdfViewer connects the pinch to the reader zoom (since 30 Nov 2026 the page's own Procreate-style pinch,
  // usePinchZoom, live then sharp; tests/browser/pinch-zoom.mjs proves it in a real browser, drawing mode included)
  const pdfViewerSource = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');
  assert.match(pdfViewerSource, /usePinchZoom\(stageRef, canvasRef, \{[^}]*onZoom: \(z\) => onFitZoom\?\.\(z\)/);
});


