// Layers that work like Procreate's (the owner, 30 Nov 2026): each layer has an opacity, the page has a Background
// colour layer at the bottom, a photo can be its own layer, and a plain layer can be filled with a colour. What's on
// screen and what's exported come from the same list (layerStack) and are painted in the same order (paintLayers).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKGROUND, addLayer, addPhotoLayer, backgroundOf, defaultLayers, downscaleSize, drawOnActive, fitInside, layerStack,
  loadLayers, moveLayer, opacityOf, paintLayers, removeLayer, renameLayer, savePageLayers, setBackground, setFill,
  setOpacity, toggleLayer,
} from '../src/lib/layers.ts';

const s = (id, layer) => ({ id, tool: 'pen', color: '#000', size: 4, opacity: 1, points: [{ x: 1, y: 1, pressure: 0.5 }], ...(layer ? { layer } : {}) });
const photo = { id: 'p1', width: 2048, height: 1024 };
const ids = (list) => list.map((x) => x.id);

test('every layer has an opacity: 100% to start, set from 0 to 100%, and it goes with the layer to the screen and exports', () => {
  let l = addLayer(defaultLayers());
  const top = l.active;
  assert.equal(opacityOf(l.layers[1]), 1, 'a new layer is fully opaque');
  l = setOpacity(l, top, 0.4);
  assert.equal(opacityOf(l.layers[1]), 0.4);
  assert.equal(opacityOf(setOpacity(l, top, 7).layers[1]), 1, 'never above 100%');
  assert.equal(opacityOf(setOpacity(l, top, -1).layers[1]), 0, 'never below 0%');
  assert.equal(opacityOf(l.layers[0]), 1, 'the other layers keep theirs');
  const stack = layerStack([s('a'), s('b', top)], l);
  assert.deepEqual(stack.layers.map((x) => [ids(x.strokes), x.opacity]), [[['a'], 1], [['b'], 0.4]]);
});

test('the Background is always at the bottom, has no colour at first (a PDF looks as before), and can be coloured, hidden and faded', () => {
  let l = defaultLayers();
  assert.deepEqual(backgroundOf(l), { visible: true, opacity: 1 }, 'no colour: nothing covers the page');
  assert.equal(layerStack([], l).background, null, 'nothing painted for a background without a colour');
  l = setBackground(l, { color: '#ffffff' });
  assert.deepEqual(layerStack([], l).background, { color: '#ffffff', opacity: 1 });
  l = setOpacity(l, BACKGROUND, 0.25);
  assert.deepEqual(layerStack([], l).background, { color: '#ffffff', opacity: 0.25 }, 'a wash over the page');
  l = toggleLayer(l, BACKGROUND);
  assert.equal(layerStack([], l).background, null, 'hidden like any other layer');
  l = toggleLayer(l, BACKGROUND);
  assert.equal(layerStack([], l).background?.color, '#ffffff', 'and shown again');
  l = setBackground(l, { color: undefined });
  assert.equal(layerStack([], l).background, null, 'back to no colour');
});

test('the Background can never be moved, deleted or drawn on, and no layer can go under it', () => {
  let l = setBackground(addLayer(defaultLayers()), { color: '#123456' });
  const before = JSON.stringify(l);
  assert.equal(JSON.stringify(moveLayer(l, BACKGROUND, 1)), before, 'it can not move up');
  const r = removeLayer(l, BACKGROUND, [s('a')]);
  assert.equal(JSON.stringify(r.layers), before, 'it can not be deleted');
  assert.equal(r.strokes.length, 1);
  assert.equal(ids(l.layers).includes(BACKGROUND), false, 'it is not one of the layers you draw on or reorder');
  l = moveLayer(l, l.layers[0].id, -1);
  assert.equal(JSON.stringify(l), before, 'the bottom drawing layer can not go under it');
  assert.equal(renameLayer(l, BACKGROUND, 'Sky').background?.color, '#123456');
});

test('a photo becomes a new layer on top, the one you are on, and it can be hidden, moved, renamed, faded and deleted like any layer', () => {
  let l = addPhotoLayer(defaultLayers(), photo, 'Holiday.jpeg');
  assert.equal(l.layers.length, 2);
  const p = l.layers[1];
  assert.deepEqual(p.photo, photo);
  assert.equal(p.name, 'Holiday', 'named after the file');
  assert.equal(l.active, p.id, 'the new photo layer is the one you are on');
  assert.equal(addPhotoLayer(l, photo, '   .png').layers[2].name, 'Photo', 'a file without a name is a Photo');
  l = setOpacity(l, p.id, 0.5);
  assert.deepEqual(layerStack([], l).layers.map((x) => [x.photo?.id, x.opacity]), [[undefined, 1], ['p1', 0.5]]);
  l = toggleLayer(l, p.id);
  assert.equal(layerStack([], l).layers.some((x) => x.photo), false, 'hidden');
  l = toggleLayer(moveLayer(l, p.id, -1), p.id);
  assert.equal(layerStack([], l).layers[0].photo?.id, 'p1', 'moved under Layer 1');
  assert.equal(renameLayer(l, p.id, 'Beach').layers[0].name, 'Beach');
  const r = removeLayer(l, p.id, []);
  assert.equal(r.layers.layers.some((x) => x.photo), false, 'deleted');
});

test('a photo is fitted inside the page, keeping its shape, in the middle', () => {
  assert.deepEqual(fitInside(2000, 1000, 800, 1000), { x: 0, y: 300, width: 800, height: 400 }, 'a wide photo on a tall page');
  assert.deepEqual(fitInside(1000, 2000, 800, 500), { x: 275, y: 0, width: 250, height: 500 }, 'a tall photo on a wide page');
  assert.deepEqual(fitInside(100, 50, 800, 400), { x: 0, y: 0, width: 800, height: 400 }, 'a small photo grows to fit');
});

test('a photo is kept at most 2048 px on its long side (4 GB phones, storage), never made bigger', () => {
  assert.deepEqual(downscaleSize(4032, 3024), { width: 2048, height: 1536 }, 'a phone camera photo');
  assert.deepEqual(downscaleSize(3000, 6000), { width: 1024, height: 2048 }, 'a tall one');
  assert.deepEqual(downscaleSize(640, 480), { width: 640, height: 480 }, 'a small one stays as it is');
  assert.deepEqual(downscaleSize(5000, 3), { width: 2048, height: 1 }, 'never 0 px');
});

test('a plain layer can be filled with a flat colour under its strokes; off at first', () => {
  let l = addLayer(defaultLayers());
  const top = l.active;
  assert.equal(layerStack([], l).layers[1].fill, undefined, 'no fill at first');
  l = setFill(l, top, '#00ff00');
  assert.equal(layerStack([s('b', top)], l).layers[1].fill, '#00ff00');
  assert.equal(layerStack([], l).layers[0].fill, undefined, 'only that layer');
  l = setFill(l, top, undefined);
  assert.equal(layerStack([], l).layers[1].fill, undefined, 'and off again');
});

test('the eraser only reaches the strokes of the layer you are on: a photo and a fill stay', () => {
  let l = setFill(addPhotoLayer(defaultLayers(), photo, 'p.png'), defaultLayers().active, '#ff0000');
  const all = [s('a'), s('b', l.active)];
  const { strokes, onActive } = drawOnActive(all, l);
  assert.deepEqual(ids(strokes), ['b'], 'the engine sees the photo layer\'s strokes only, not the photo');
  const next = onActive([]); // erased everything it could reach
  assert.deepEqual(ids(next), ['a']);
  const stack = layerStack(next, l);
  assert.equal(stack.layers[1].photo?.id, 'p1', 'the photo is still there');
  assert.equal(stack.layers[0].fill, '#ff0000', 'the fill is still there');
});

test('what is shown and exported: Background, then each visible layer bottom to top with its fill, photo and strokes', () => {
  let l = setBackground(defaultLayers(), { color: '#0000ff' });
  const base = l.active;
  l = addPhotoLayer(l, photo, 'p.png');
  const ph = l.active;
  l = addLayer(l);
  const hidden = l.active;
  l = toggleLayer(setFill(l, base, '#00ff00'), hidden);
  const stack = layerStack([s('top', ph), s('h', hidden), s('a'), s('stray', 'gone')], l);
  assert.deepEqual(stack.background, { color: '#0000ff', opacity: 1 });
  assert.deepEqual(stack.layers.map((x) => x.id), [base, ph], 'the hidden layer is left out');
  assert.deepEqual(ids(stack.layers[0].strokes), ['a', 'stray'], 'a stroke from a deleted layer is on the bottom layer, as before');
  assert.equal(stack.layers[0].fill, '#00ff00');
  assert.deepEqual(ids(stack.layers[1].strokes), ['top']);
});

// A pretend canvas that writes down what is painted, in order.
function recorder(name, log) {
  const ctx = {
    globalAlpha: 1, fillStyle: '', name,
    save() {}, restore() { this.globalAlpha = 1; }, setTransform() {}, clearRect() { log.push(`${name} clear`); },
    fillRect(x, y, w, h) { log.push(`${name} fill ${this.fillStyle} ${this.globalAlpha} ${x},${y},${w},${h}`); },
    drawImage(img, x, y, w, h) { log.push(`${name} image ${img.name ?? img} ${this.globalAlpha}${w === undefined ? '' : ` ${x},${y},${w},${h}`}`); },
  };
  return ctx;
}

test('an export paints in the right order: page, Background, then each layer\'s fill, photo and strokes, a faded layer as a whole', () => {
  let l = setOpacity(setBackground(defaultLayers(), { color: '#0000ff' }), BACKGROUND, 0.5);
  const base = l.active;
  l = setFill(l, base, '#00ff00');
  l = addPhotoLayer(l, { id: 'p1', width: 2000, height: 1000 }, 'p.png');
  const ph = l.active;
  l = setOpacity(l, ph, 0.4);
  const log = [];
  const page = recorder('page', log);
  const layer = recorder('layer', log);
  paintLayers(page, layerStack([s('a'), s('b', ph)], l), { width: 800, height: 1000 }, {
    photo: (id) => ({ name: id }),
    drawStrokes: (ctx, strokes) => log.push(`${ctx.name} strokes ${ids(strokes).join(',')}`),
    layerCanvas: () => ({ canvas: { name: 'faded-layer' }, ctx: layer }),
  });
  assert.deepEqual(log, [
    'page fill #0000ff 0.5 0,0,800,1000', // the Background, at its opacity
    'page fill #00ff00 1 0,0,800,1000', // Layer 1's fill, under its strokes
    'page strokes a',
    'layer clear', // the faded photo layer is painted on its own, then laid on at 40%
    'layer image p1 1 0,300,800,400', // fitted inside the page, in the middle
    'layer strokes b',
    'page image faded-layer 0.4',
  ]);
});

test('a hidden or 0% layer paints nothing, and a page with no Background colour paints only its strokes, as before', () => {
  let l = addLayer(defaultLayers());
  l = setOpacity(l, l.active, 0);
  const log = [];
  paintLayers(recorder('page', log), layerStack([s('a'), s('b', l.active)], l), { width: 10, height: 10 }, {
    photo: () => undefined, drawStrokes: (ctx, strokes) => log.push(`${ctx.name} strokes ${ids(strokes).join(',')}`), layerCanvas: () => { throw new Error('not needed'); },
  });
  assert.deepEqual(log, ['page strokes a']);
});

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), clear: () => map.clear() };
}

test('opacity, Background, fills and photo layers are kept on the device; layers saved before this still load; no picture data in them', () => {
  const prev = globalThis.localStorage;
  globalThis.localStorage = memoryStorage();
  try {
    globalThis.localStorage.setItem('pipreader.layersByDocument', JSON.stringify({ old: { layers: [{ id: 'base', name: 'Layer 1', visible: true }], active: 'base' } }));
    const old = loadLayers('old');
    assert.deepEqual(backgroundOf(old), { visible: true, opacity: 1 }, 'a page from before has a Background without colour');
    assert.equal(opacityOf(old.layers[0]), 1, 'and its layer is fully opaque');
    let l = setBackground(defaultLayers(), { color: '#ffeedd' });
    l = setOpacity(setFill(l, l.active, '#00ff00'), l.active, 0.3);
    l = addPhotoLayer(l, photo, 'p.png');
    savePageLayers('doc:1', l);
    assert.deepEqual(loadLayers('doc:1'), l, 'everything comes back after a reload');
    const raw = globalThis.localStorage.getItem('pipreader.layersByDocument');
    assert.equal(raw.includes('data:'), false, 'the photo itself is stored elsewhere (IndexedDB), only its id and size here');
    assert.ok(raw.length < 1000, `small: ${raw.length} characters`);
  } finally {
    globalThis.localStorage = prev;
  }
});
