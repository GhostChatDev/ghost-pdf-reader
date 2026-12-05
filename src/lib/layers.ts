// Drawing layers, Procreate-style (the owner, 29 Nov 2026: draw on a Ghost Media picture "with layers in and out").
// Each page has its own layers, bottom to top. You draw on the active one; a hidden layer isn't shown or exported;
// deleting a layer deletes its strokes. Strokes made before layers existed have no layer: they're on "Layer 1".
// Like Procreate (30 Nov 2026): every layer has an opacity; a layer can be a photo (kept in IndexedDB by
// lib/layer-photos.ts, here only its id and size) or be filled with a flat colour under its strokes; and under all the
// layers is the page's Background, a colour (none at first, so a PDF looks as before) that can't move or be deleted.
import type { Stroke } from './storage';

export type LayerPhoto = { id: string; width: number; height: number };
export type Layer = { id: string; name: string; visible: boolean; opacity?: number /* 0-1, none = 1 */; fill?: string; photo?: LayerPhoto };
export type Background = { color?: string /* none = no colour */; visible: boolean; opacity?: number };
export type Layers = { layers: Layer[]; active: string; background?: Background };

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
  return { ...l, layers: [...l.layers, layer], active: layer.id };
}

export const setActive = (l: Layers, id: string): Layers => (l.layers.some((x) => x.id === id) ? { ...l, active: id } : l);
export function toggleLayer(l: Layers, id: string): Layers {
  if (id === BACKGROUND) return setBackground(l, { visible: !backgroundOf(l).visible });
  return { ...l, layers: l.layers.map((x) => (x.id === id ? { ...x, visible: !x.visible } : x)) };
}

// The Background: not one of the layers you draw on or reorder, so nothing can move it, delete it or go under it.
export const BACKGROUND = 'background';
const clamp01 = (n: number) => (Number.isFinite(n) ? Math.round(Math.min(1, Math.max(0, n)) * 100) / 100 : 1);
export const opacityOf = (x: { opacity?: number }): number => clamp01(x.opacity ?? 1);
export const backgroundOf = (l: Layers): Background & { opacity: number } => ({ visible: true, ...l.background, opacity: opacityOf(l.background ?? {}) });
export function setBackground(l: Layers, patch: Partial<Background>): Layers {
  const background = { ...backgroundOf(l), ...patch };
  if (!background.color) delete background.color;
  return { ...l, background };
}
const patchLayer = (l: Layers, id: string, patch: Partial<Layer>): Layers => ({ ...l, layers: l.layers.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
export const setOpacity = (l: Layers, id: string, value: number): Layers => (id === BACKGROUND ? setBackground(l, { opacity: clamp01(value) }) : patchLayer(l, id, { opacity: clamp01(value) }));
// A flat colour under the layer's strokes (Procreate's Fill layer); none takes it away.
export function setFill(l: Layers, id: string, color: string | undefined): Layers {
  return { ...l, layers: l.layers.map((x) => { if (x.id !== id) return x; const { fill: _gone, ...rest } = x; return color ? { ...rest, fill: color } : rest; }) };
}

// A photo is a new layer on top, named after its file, and the one you're on (you can draw on it, like Procreate).
export function addPhotoLayer(l: Layers, photo: LayerPhoto, fileName: string): Layers {
  const name = fileName.replace(/\.[^.]*$/, '').trim().slice(0, 40) || 'Photo';
  const layer: Layer = { id: newId(), name, visible: true, photo };
  return { ...l, layers: [...l.layers, layer], active: layer.id };
}
// Fitted inside the page, keeping its shape, in the middle (in the page's own units, so it zooms with the page).
export function fitInside(width: number, height: number, boxWidth: number, boxHeight: number) {
  const scale = Math.min(boxWidth / width, boxHeight / height);
  const w = width * scale, h = height * scale;
  return { x: (boxWidth - w) / 2, y: (boxHeight - h) / 2, width: w, height: h };
}
// Kept at most max px on its long side (layer-photos.ts: 4096, or 2048 on 4 GB phones); never made bigger.
export function downscaleSize(width: number, height: number, max = 2048) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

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
  return { layers: { ...l, layers, active }, strokes: strokes.filter((s) => layerOf(s) !== id) };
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

// What's shown and exported, Procreate-style: the Background (when it has a colour and is shown), then each visible
// layer, bottom to top, with its opacity, fill, photo and strokes (a stroke whose layer is gone is on the bottom one).
export type StackLayer = { id: string; opacity: number; fill?: string; photo?: LayerPhoto; strokes: Stroke[] };
export type LayerStack = { background: { color: string; opacity: number } | null; layers: StackLayer[] };
export function layerStack(strokes: Stroke[], l: Layers): LayerStack {
  const bg = backgroundOf(l);
  const known = new Set(l.layers.map((x) => x.id));
  const on = (s: Stroke) => (known.has(layerOf(s)) ? layerOf(s) : l.layers[0]?.id);
  return {
    background: bg.visible && bg.color ? { color: bg.color, opacity: bg.opacity } : null,
    layers: l.layers.filter((x) => x.visible).map((x) => ({ id: x.id, opacity: opacityOf(x), ...(x.fill ? { fill: x.fill } : {}), ...(x.photo ? { photo: x.photo } : {}), strokes: strokes.filter((s) => on(s) === x.id) })),
  };
}

// Paints a stack onto a canvas for the PNG and PDF exports (lib/markup.ts), in the same order as the screen. A layer
// under 100% is painted on its own canvas first and laid on as a whole, as Procreate does; at 100% it's painted
// straight on, exactly as before layers had opacity.
type Paintable = Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'fillRect' | 'clearRect' | 'drawImage' | 'setTransform' | 'globalAlpha' | 'fillStyle'>;
export type PaintTools<C extends Paintable> = {
  photo: (id: string) => CanvasImageSource | undefined;
  drawStrokes: (ctx: C, strokes: Stroke[]) => void;
  layerCanvas: () => { canvas: CanvasImageSource; ctx: C }; // the same size and scale as the page's
};
export function paintLayers<C extends Paintable>(ctx: C, stack: LayerStack, size: { width: number; height: number }, tools: PaintTools<C>): void {
  const { width, height } = size;
  if (stack.background) { ctx.save(); ctx.globalAlpha = stack.background.opacity; ctx.fillStyle = stack.background.color; ctx.fillRect(0, 0, width, height); ctx.restore(); }
  for (const layer of stack.layers) {
    if (layer.opacity <= 0) continue;
    const own = layer.opacity < 1 ? tools.layerCanvas() : null;
    const target = own ? own.ctx : ctx;
    if (own) target.clearRect(0, 0, width, height);
    if (layer.fill) { target.save(); target.fillStyle = layer.fill; target.fillRect(0, 0, width, height); target.restore(); }
    const picture = layer.photo && tools.photo(layer.photo.id);
    if (layer.photo && picture) { const r = fitInside(layer.photo.width, layer.photo.height, width, height); target.drawImage(picture, r.x, r.y, r.width, r.height); }
    if (layer.strokes.length) tools.drawStrokes(target, layer.strokes);
    if (own) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = layer.opacity; ctx.drawImage(own.canvas, 0, 0); ctx.restore(); }
  }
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
export const photosOf = (l: Layers): string[] => l.layers.flatMap((x) => (x.photo ? [x.photo.id] : []));
export function savePageLayers(pageKey: string, layers: Layers): Record<string, Layers> {
  const merged = { ...loadAllLayers(), [pageKey]: layers };
  try { localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(merged)); } catch { /* full or blocked: kept for this visit */ }
  return merged;
}
