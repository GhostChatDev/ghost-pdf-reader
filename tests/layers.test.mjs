// Drawing layers, Procreate-style (the owner, 29 Nov 2026: draw on a Ghost Media picture "with layers in and out"):
// add, hide or show, delete and reorder layers; you draw on the layer you pick; what's hidden isn't shown or exported.
// Drawings made before layers existed are on "Layer 1".
import test from 'node:test';
import assert from 'node:assert/strict';
import { addLayer, defaultLayers, drawOnActive, layerOf, moveLayer, removeLayer, renameLayer, setActive, shownInOrder, toggleLayer } from '../src/lib/layers.ts';

const s = (id, layer) => ({ id, tool: 'pen', color: '#000', size: 4, opacity: 1, points: [{ x: 1, y: 1, pressure: 0.5 }], ...(layer ? { layer } : {}) });

test('a page starts with one layer, and drawings from before layers are on it', () => {
  const l = defaultLayers();
  assert.equal(l.layers.length, 1);
  assert.equal(l.layers[0].name, 'Layer 1');
  assert.equal(layerOf(s('old')), l.active);
  assert.deepEqual(shownInOrder([s('old')], l).map((x) => x.id), ['old']);
});

test('a new layer goes on top and becomes the one you draw on', () => {
  const l = addLayer(defaultLayers());
  assert.equal(l.layers.length, 2);
  assert.equal(l.layers[1].name, 'Layer 2');
  assert.equal(l.active, l.layers[1].id);
});

test('you draw on the active layer only: the other layers keep their strokes, and the eraser never reaches them', () => {
  const l = addLayer(defaultLayers());
  const all = [s('a'), s('b', l.active)];
  const { strokes, onActive } = drawOnActive(all, l);
  assert.deepEqual(strokes.map((x) => x.id), ['b'], 'the engine sees the active layer only');
  const next = onActive([s('c')]); // erased b, drew c
  assert.deepEqual(next.map((x) => x.id).sort(), ['a', 'c']);
  assert.equal(next.find((x) => x.id === 'c').layer, l.active, 'a new stroke is on the active layer');
});

test('hiding a layer hides its strokes; showing it brings them back', () => {
  let l = addLayer(defaultLayers());
  const top = l.active;
  const all = [s('a'), s('b', top)];
  l = toggleLayer(l, top);
  assert.deepEqual(shownInOrder(all, l).map((x) => x.id), ['a']);
  l = toggleLayer(l, top);
  assert.deepEqual(shownInOrder(all, l).map((x) => x.id), ['a', 'b']);
});

test('layers are drawn bottom to top, and moving one changes what is on top', () => {
  let l = addLayer(defaultLayers());
  const base = l.layers[0].id, top = l.layers[1].id;
  const all = [s('t', top), s('b')];
  assert.deepEqual(shownInOrder(all, l).map((x) => x.id), ['b', 't'], 'the bottom layer first');
  l = moveLayer(l, top, -1);
  assert.deepEqual(l.layers.map((x) => x.id), [top, base]);
  assert.deepEqual(shownInOrder(all, l).map((x) => x.id), ['t', 'b']);
});

test('deleting a layer deletes its strokes; the last layer can never be deleted', () => {
  let l = addLayer(defaultLayers());
  const top = l.active;
  const r = removeLayer(l, top, [s('a'), s('b', top)]);
  assert.deepEqual(r.strokes.map((x) => x.id), ['a']);
  assert.equal(r.layers.layers.length, 1);
  assert.notEqual(r.layers.active, top, 'the active layer moves to one that still exists');
  const last = removeLayer(r.layers, r.layers.layers[0].id, r.strokes);
  assert.equal(last.layers.layers.length, 1, 'one layer always stays');
  assert.equal(last.strokes.length, 1);
});

test('pick a layer to draw on, and rename it', () => {
  let l = addLayer(defaultLayers());
  l = setActive(l, l.layers[0].id);
  assert.equal(l.active, l.layers[0].id);
  l = renameLayer(l, l.layers[0].id, '  Sky  ');
  assert.equal(l.layers[0].name, 'Sky');
  assert.equal(renameLayer(l, l.layers[0].id, '   ').layers[0].name, 'Sky', 'an empty name keeps the old one');
});
