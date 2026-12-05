// The Pick tool, over the drawing layer (DrawingTools; loaded the first time Pick is used, so the first load stays the
// same size): tap a line, a sticky note or a picture to select it, or draw a loop around several. A dashed frame shows
// what is selected; Delete (the button above the frame, or the Delete or Backspace key) removes it, Escape lets go.
// Cmd/Ctrl+C copies it, Cmd/Ctrl+V pastes it (lib/clipboard.ts) on this page or another; one Undo takes a paste back.
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { layerStack, type Layers } from '../lib/layers';
import { deletePhoto, loadPhoto, savePhoto } from '../lib/layer-photos';
import type { Stroke } from '../lib/storage';
import { copyPicked, firstTime, heldClip, holdClip, pasteClip } from '../lib/clipboard';
import { boundsOf, hitTest, lassoPick, NONE, photoBoxes, removePicked, type Picked, type Pt } from '../lib/select';

const makeId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `c${Date.now()}${Math.random().toString(36).slice(2)}`);

// Its look, kept here so loading Pick is one small file (a separate .css would add a loader to the first load).
const LOOK = `.pick-layer{position:absolute;inset:0;width:100%;height:100%;z-index:4;touch-action:none;cursor:default}.pick-loop,.pick-frame{fill:none;stroke:var(--aqua,#0e8a7d)}.pick-frame{fill:color-mix(in srgb,var(--aqua,#0e8a7d) 8%,transparent)}.pick-delete{position:absolute;z-index:5;display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border:1px solid var(--border);border-radius:999px;background:var(--surface,#fff);color:var(--ink,#172a26);font:inherit;font-size:14px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.18);cursor:pointer}`;

export default function PickLayer({ width, height, pageWidth, pageHeight, strokes, layers, onChange, onLayers }: {
  width: number; height: number; pageWidth: number; pageHeight: number;
  strokes: Stroke[]; layers: Layers; onChange: (strokes: Stroke[]) => void; onLayers?: (layers: Layers) => void;
}) {
  const [picked, setPicked] = useState<Picked>(NONE);
  const [loop, setLoop] = useState<Pt[] | null>(null);
  const scale = pageWidth > 0 ? width / pageWidth : 1;
  const shown = layerStack(strokes, layers).layers.flatMap((layer) => layer.strokes); // what can be picked: what is shown
  const photos = photoBoxes(layers, pageWidth, pageHeight);
  const at = (event: React.PointerEvent<SVGSVGElement>): Pt => { const box = event.currentTarget.getBoundingClientRect(); return { x: (event.clientX - box.left) * pageWidth / (box.width || 1), y: (event.clientY - box.top) * pageHeight / (box.height || 1) }; };
  function down(event: React.PointerEvent<SVGSVGElement>) {
    if (!event.isPrimary) { setLoop(null); return; } // a second finger: the page's pinch, not a loop
    event.preventDefault();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    setLoop([at(event)]);
  }
  function up(event: React.PointerEvent<SVGSVGElement>) {
    if (!loop || event.type === 'pointercancel') { setLoop(null); return; }
    const points = [...loop, at(event)];
    const far = points.some((p) => Math.hypot(p.x - points[0].x, p.y - points[0].y) * scale > 10); // moved: a loop, else a tap
    setPicked(far ? lassoPick(shown, photos, points) : hitTest(shown, photos, points[0], 12 / scale));
    setLoop(null);
  }
  function remove() {
    const out = removePicked(strokes, layers, picked);
    if (out.strokes.length !== strokes.length) onChange(out.strokes);
    if (out.gonePhotos.length && onLayers) { onLayers(out.layers); out.gonePhotos.forEach((id) => void deletePhoto(id)); } // its picture goes from the device too
    setPicked(NONE);
  }
  const frame = boundsOf(shown, photos, picked);
  function copy() {
    const blobs: Record<string, Blob> = {};
    holdClip({ ...copyPicked(strokes, layers, picked), blobs });
    // Each copied picture's file, read now, so it can still be pasted after the original is deleted.
    for (const x of layers.layers) if (x.photo && picked.photos.includes(x.id)) { const id = x.photo.id; void loadPhoto(id).then((blob) => { if (blob) blobs[id] = blob; }); }
  }
  async function paste() {
    const clip = heldClip();
    if (!clip) return;
    const out = pasteClip(strokes, layers, clip, makeId);
    holdClip(out.clip);
    if (out.picked.strokes.length) onChange(out.strokes);
    setPicked(out.picked);
    const saved = await Promise.all(out.photos.map(async ({ from, to }) => {
      const blob = clip.blobs?.[from] ?? await loadPhoto(from);
      return blob ? savePhoto(to, blob).then(() => true, () => false) : false;
    }));
    // A picture whose file could not be read or kept (a full device) is left out, never shown as an empty box.
    if (saved.some(Boolean) && onLayers) onLayers({ ...out.layers, layers: out.layers.layers.filter((x) => !x.photo || !out.photos.some((p, i) => p.to === x.photo!.id && !saved[i])) });
  }
  useEffect(() => { // the keys, never while typing in a box
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === 'v' && !event.shiftKey && !event.altKey) { if (heldClip() && firstTime(event)) { event.preventDefault(); void paste(); } return; }
      if (!frame) return;
      if ((event.metaKey || event.ctrlKey) && key === 'c' && !event.shiftKey && !event.altKey) { event.preventDefault(); copy(); }
      else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(); }
      else if (event.key === 'Escape') setPicked(NONE);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const pad = 4 / scale, line = { strokeWidth: 1.5 / scale, strokeDasharray: `${6 / scale} ${4 / scale}` };
  return <>
    <style>{LOOK}</style>
    <svg className="pick-layer" viewBox={`0 0 ${pageWidth} ${pageHeight}`} width={width} height={height} aria-label="Pick drawings, notes and pictures" onContextMenu={(event) => event.preventDefault()} onPointerDown={down} onPointerMove={(event) => { if (loop && event.isPrimary) setLoop([...loop, at(event)]); }} onPointerUp={up} onPointerCancel={up}>
      {loop && loop.length > 1 && <polyline className="pick-loop" points={loop.map((p) => `${p.x},${p.y}`).join(' ')} {...line} />}
      {frame && <rect className="pick-frame" x={frame.x - pad} y={frame.y - pad} width={frame.width + pad * 2} height={frame.height + pad * 2} {...line} />}
    </svg>
    {frame && <button type="button" className="pick-delete" style={{ left: Math.max(0, Math.min(width - 104, (frame.x - pad) * scale)), top: Math.max(0, (frame.y - pad) * scale - 48) }} onClick={remove}><Trash2 size={16} />Delete</button>}
  </>;
}
