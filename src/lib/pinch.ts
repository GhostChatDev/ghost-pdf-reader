// Procreate-style zoom: the numbers (components/usePinchZoom.ts does the touching). While pinching, the page and its
// drawing are scaled live as one picture (a CSS transform: smooth, nothing redrawn); on letting go the page is drawn
// sharp at the new zoom and scrolled so the spot that was under the fingers is under them again. A quick pinch in fits
// the page to the screen. No runtime imports: the tests load this file directly.

export type Point = { x: number; y: number };

export const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
export const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// The live scale, held so the zoom it leads to stays between min and max.
export function heldScale(zoom: number, scale: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, zoom * scale)) / zoom;
}

// Letting go. A quick pinch in (under 350 ms, to under 70%) fits the page, as in Procreate; otherwise the zoom it was
// pinched to, rounded to whole percents.
export function pinchEnd(o: { zoom: number; scale: number; ms: number; min: number; max: number }): { fit: true } | { fit: false; zoom: number } {
  if (o.ms < 350 && o.scale < 0.7) return { fit: true };
  return { fit: false, zoom: Math.round(Math.min(o.max, Math.max(o.min, o.zoom * o.scale)) * 100) / 100 };
}

// After the sharp redraw: how far to scroll so the page spot at `fraction` (0 to 1 across and down) lands at `target`
// (screen pixels). `page` is where the page is on screen now.
export function anchorDelta(o: { fraction: Point; target: Point; page: { left: number; top: number; width: number; height: number } }): { dx: number; dy: number } {
  return {
    dx: Math.round(o.page.left + o.fraction.x * o.page.width - o.target.x),
    dy: Math.round(o.page.top + o.fraction.y * o.page.height - o.target.y),
  };
}

// A trackpad pinch arrives as ctrl + wheel events: each one scales by a little, the same amount in and out, and one
// event never jumps more than a step (a mouse wheel's big notches).
export function wheelScale(deltaY: number): number {
  const d = Math.max(-60, Math.min(60, deltaY));
  return Math.exp(-d * 0.01);
}
