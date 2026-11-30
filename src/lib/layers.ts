// Drawing layers, Procreate-style (the owner, 29 Nov 2026: draw on a Ghost Media picture "with layers in and out").
// Each page has its own layers, bottom to top. You draw on the active one; a hidden layer isn't shown or exported;
// deleting a layer deletes its strokes. Strokes made before layers existed have no layer: they're on "Layer 1".
import type { Stroke } from './storage';

export type Layer = { id: string; name: string; visible: boolean };
export type Layers = { layers: Layer[]; active: string };

const BASE = 'base';
export const defaultLayers = (): Layers => ({ layers: [{ id: BASE, name: 'Layer 1', visible: true }], active: BASE });
export const layerOf = (stroke: Pick<Stroke, 'layer'>): string => stroke.layer ?? BASE;

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `l${Date.now()}${Math.random().toString(36).slice(2)}`);

// A new layer on top, and you draw on it.
export function addLayer(l: Layers): Layers {
  const used = new Set(l.layers.map((x) => x.name));
  let n = l.layers.length + 1;
  while (used.has(`Layer ${n}`)) n += 1;
  const layer = { id: newId(), name: `Layer ${n}`, visible: true };
  return { layers: [...l.layers, layer], active: layer.id };
}

export const setActive = (l: Layers, id: string): Layers => (l.layers.some((x) => x.id === id) ? { ...l, active: id } : l);
export const toggleLayer = (l: Layers, id: string): Layers => ({ ...l, layers: l.layers.map((x) => (x.id === id ? { ...x, visible: !x.visible } : x)) });

export function renameLayer(l: Layers, id: string, name: string): Layers {
  const clean = name.trim().slice(0, 40);
  return clean ? { ...l, layers: l.layers.map((x) => (x.id === id ? { ...x, name: clean } : x)) } : l;
}

// Up (+1) moves a layer above the next one; down (-1) below the one under it.
export function moveLayer(l: Layers, id: string, by: 1 | -1): Layers {
  const i = l.layers.findIndex((x) => x.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= l.layers.length) return l;
  const layers = [...l.layers];
  [layers[i], layers[j]] = [layers[j], layers[i]];
  return { ...l, layers };
}

// The layer and everything drawn on it goes. One layer always stays.
export function removeLayer(l: Layers, id: string, strokes: Stroke[]): { layers: Layers; strokes: Stroke[] } {
  if (l.layers.length <= 1 || !l.layers.some((x) => x.id === id)) return { layers: l, strokes };
  const layers = l.layers.filter((x) => x.id !== id);
  const active = l.active === id ? layers[layers.length - 1].id : l.active;
  return { layers: { layers, active }, strokes: strokes.filter((s) => layerOf(s) !== id) };
}

// What's shown (and exported): the visible layers' strokes, bottom layer first, each layer in the order it was drawn.
export function shownInOrder(strokes: Stroke[], l: Layers): Stroke[] {
  const order = new Map(l.layers.map((x, i) => [x.id, i]));
  const visible = new Set(l.layers.filter((x) => x.visible).map((x) => x.id));
  return strokes
    .map((s, i) => ({ s, i, at: order.get(layerOf(s)) ?? 0 }))
    .filter(({ s }) => visible.has(order.has(layerOf(s)) ? layerOf(s) : l.layers[0].id))
    .sort((a, b) => a.at - b.at || a.i - b.i)
    .map(({ s }) => s);
}

// Drawing and erasing touch the active layer only: the engine gets its strokes, and what it hands back replaces them.
export function drawOnActive(all: Stroke[], l: Layers): { strokes: Stroke[]; onActive: (next: Stroke[]) => Stroke[] } {
  const mine = (s: Stroke) => layerOf(s) === l.active;
  return {
    strokes: all.filter(mine),
    onActive: (next) => [...all.filter((s) => !mine(s)), ...next.map((s) => (layerOf(s) === l.active ? s : { ...s, layer: l.active }))],
  };
}

// Each page's layers, kept on the device next to its strokes (lib/storage.ts keeps the strokes). Here, not in
// storage.ts, so storage.ts keeps no imports (its tests load it directly).
export const LAYERS_STORAGE_KEY = 'pipreader.layersByDocument';
export function loadAllLayers(): Record<string, Layers> {
  try { return JSON.parse(localStorage.getItem(LAYERS_STORAGE_KEY) || '{}') as Record<string, Layers>; } catch { return {}; }
}
export const loadLayers = (pageKey: string): Layers => loadAllLayers()[pageKey] ?? defaultLayers();
export function savePageLayers(pageKey: string, layers: Layers): Record<string, Layers> {
  const merged = { ...loadAllLayers(), [pageKey]: layers };
  try { localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(merged)); } catch { /* full or blocked: kept for this visit */ }
  return merged;
}
