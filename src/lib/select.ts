// The Pick tool (DrawingTools): tap a line, a sticky note or a picture to select it, or draw a loop around several. All in
// page units. Loaded only when Pick is used, so the reader's first load does not grow.
import { fitInside, type Layers } from './layers.ts';
import type { Stroke } from './storage';

export type Pt = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };
export type PhotoBox = Box & { id: string }; // id: the picture's layer
export type Picked = { strokes: string[]; photos: string[] };
export const NONE: Picked = { strokes: [], photos: [] };

const NOTE = { width: 140, height: 54 }; // a sticky note's box, as DrawingTools paints it

// The pictures shown on the page, top layer first, where they are fitted.
export function photoBoxes(l: Layers, pageWidth: number, pageHeight: number): PhotoBox[] {
  return l.layers.filter((x) => x.visible && x.photo).reverse().map((x) => ({ id: x.id, ...fitInside(x.photo!.width, x.photo!.height, pageWidth, pageHeight) }));
}

function strokeBox(s: Stroke): Box {
  if (s.tool === 'note') return { x: s.points[0].x, y: s.points[0].y, ...NOTE };
  const xs = s.points.map((p) => p.x), ys = s.points.map((p) => p.y), pad = s.size / 2;
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  return { x, y, width: Math.max(...xs) + pad - x, height: Math.max(...ys) + pad - y };
}
const inBox = (p: Pt, b: Box) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
function toSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// What a tap at p picks: the newest line or note under it (within reach, page units), else the top picture under it.
export function hitTest(strokes: Stroke[], photos: PhotoBox[], p: Pt, reach: number): Picked {
  for (let i = strokes.length - 1; i >= 0; i -= 1) {
    const s = strokes[i];
    if (!s.points.length) continue;
    const hit = s.tool === 'note' ? inBox(p, strokeBox(s)) : s.points.length === 1 ? Math.hypot(p.x - s.points[0].x, p.y - s.points[0].y) <= reach + s.size / 2 : s.points.slice(1).some((b, j) => toSegment(p, s.points[j], b) <= reach + s.size / 2);
    if (hit) return { strokes: [s.id], photos: [] };
  }
  const photo = photos.find((b) => inBox(p, b));
  return photo ? { strokes: [], photos: [photo.id] } : NONE;
}

function inLoop(p: Pt, loop: Pt[]) { // even-odd rule
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i, i += 1) {
    const a = loop[i], b = loop[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
const middle = (b: Box): Pt => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

// A loop picks each line with at least half its points inside, and each note and picture whose middle is inside.
export function lassoPick(strokes: Stroke[], photos: PhotoBox[], loop: Pt[]): Picked {
  if (loop.length < 3) return NONE;
  return {
    strokes: strokes.filter((s) => s.points.length && (s.tool === 'note' ? inLoop(middle(strokeBox(s)), loop) : s.points.filter((p) => inLoop(p, loop)).length * 2 >= s.points.length)).map((s) => s.id),
    photos: photos.filter((b) => inLoop(middle(b), loop)).map((b) => b.id),
  };
}

// The frame around everything picked, or null when nothing is.
export function boundsOf(strokes: Stroke[], photos: PhotoBox[], picked: Picked): Box | null {
  const boxes = [...strokes.filter((s) => s.points.length && picked.strokes.includes(s.id)).map(strokeBox), ...photos.filter((b) => picked.photos.includes(b.id))];
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
}

// Delete: the picked lines and notes go; a picked picture leaves its layer (the layer and its drawings stay), and its id
// is handed back so the app can free it from the device.
export function removePicked(strokes: Stroke[], l: Layers, picked: Picked): { strokes: Stroke[]; layers: Layers; gonePhotos: string[] } {
  const gonePhotos = l.layers.flatMap((x) => (x.photo && picked.photos.includes(x.id) ? [x.photo.id] : []));
  const layers = gonePhotos.length ? { ...l, layers: l.layers.map((x) => { if (!picked.photos.includes(x.id)) return x; const { photo: _gone, ...rest } = x; return rest; }) } : l;
  return { strokes: strokes.filter((s) => !picked.strokes.includes(s.id)), layers, gonePhotos };
}
