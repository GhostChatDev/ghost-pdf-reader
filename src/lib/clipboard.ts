// Copy and paste for Pick (PickLayer; loaded only when Pick is used, so the first load does not grow). What is copied
// stays in this tab's memory: paste it on this page or any other, in any document, as many times as you like.
import type { Layer, Layers } from './layers';
import type { Picked } from './select';
import type { Stroke } from './storage';

export type ClipPhoto = { id: string; name: string; width: number; height: number };
export type Clip = { strokes: Stroke[]; photos: ClipPhoto[]; pastes: number; blobs?: Record<string, Blob> };

const SHIFT = 16; // each paste lands this much lower and further right (page units), so it never hides the last one

let held: Clip | null = null;
export const heldClip = () => held;
export function holdClip(clip: Clip | null) { held = clip; }

// Two pages on screen (two-page and continuous views) each have a Pick layer: a key is handled once.
const seen = new WeakSet<Event>();
export function firstTime(event: Event) { if (seen.has(event)) return false; seen.add(event); return true; }

export function copyPicked(strokes: Stroke[], l: Layers, picked: Picked): Clip {
  return {
    strokes: strokes.filter((s) => picked.strokes.includes(s.id)).map((s) => ({ ...s, points: s.points.map((p) => ({ ...p })) })),
    photos: l.layers.flatMap((x) => (x.photo && picked.photos.includes(x.id) ? [{ id: x.photo.id, name: x.name, width: x.photo.width, height: x.photo.height }] : [])),
    pastes: 0,
  };
}

// The copy goes onto the active layer of the page you are on; pictures as new layers on top, each with its own stored
// picture (`photos`: which stored picture to copy to which new id). The pasted things are selected next.
export function pasteClip(strokes: Stroke[], l: Layers, clip: Clip, makeId: () => string) {
  const shift = SHIFT * (clip.pastes + 1), group = makeId();
  const added = clip.strokes.map((s) => ({ ...s, id: makeId(), layer: l.active, group, points: s.points.map((p) => ({ ...p, x: p.x + shift, y: p.y + shift })) }));
  const photos = clip.photos.map((p) => ({ from: p.id, to: makeId() }));
  const newLayers: Layer[] = clip.photos.map((p, i) => ({ id: makeId(), name: `${p.name} copy`.slice(0, 40), visible: true, photo: { id: photos[i].to, width: p.width, height: p.height } }));
  return {
    strokes: [...strokes, ...added],
    layers: newLayers.length ? { ...l, layers: [...l.layers, ...newLayers] } : l,
    photos,
    picked: { strokes: added.map((s) => s.id), photos: newLayers.map((x) => x.id) },
    clip: { ...clip, pastes: clip.pastes + 1 },
  };
}
