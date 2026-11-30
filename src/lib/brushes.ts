// PipReader's own brushes (the owner, 30 Nov 2026), of the kinds artists use with S Pen on a Galaxy and Apple Pencil on
// an iPad. None is copied from anyone: the shapes are simple rules below, drawn the same on screen (DrawingTools) and in
// the PNG and PDF exports (markup.ts). Widths are in page units, like the strokes. No runtime imports: tests load it.
import type { Stroke, StrokePoint } from './storage';

export type LibraryBrush = 'fountain' | 'calligraphy' | 'watercolor' | 'crayon' | 'airbrush' | 'monoline';
export const BRUSHES: readonly { id: LibraryBrush; label: string; hint: string }[] = [
  { id: 'fountain', label: 'Fountain pen', hint: 'Ink that swells when you press or slow down, with tapered ends.' },
  { id: 'calligraphy', label: 'Calligraphy', hint: 'A flat nib: thick across, thin along. Turn the pen to turn the nib.' },
  { id: 'watercolor', label: 'Watercolour', hint: 'Soft, see-through washes that deepen where they overlap.' },
  { id: 'crayon', label: 'Crayon', hint: 'A waxy, grainy line, like crayon on paper.' },
  { id: 'airbrush', label: 'Airbrush', hint: 'A soft spray for shading and glows.' },
  { id: 'monoline', label: 'Monoline', hint: 'One even width, for clean lettering and diagrams.' },
];
const LIBRARY = new Set<string>(BRUSHES.map((b) => b.id));
export const isLibraryBrush = (tool: string): tool is LibraryBrush => LIBRARY.has(tool);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const press = (a: StrokePoint, b: StrokePoint) => clamp((a.pressure + b.pressure) / 2, 0.05, 1);
const round2 = (v: number) => Math.round(v * 100) / 100;

// The width of one segment (from `a` to `b`, the `index`-th of `count`), or null for a classic tool, which keeps its own
// rule (storage.ts strokeSegmentWidth) — except a pencil held at a slant, which shades wider, like a real one.
export function brushWidth(stroke: Pick<Stroke, 'tool' | 'size'>, a: StrokePoint, b: StrokePoint, index: number, count: number): number | null {
  const size = stroke.size;
  const p = press(a, b);
  switch (stroke.tool) {
    case 'fountain': {
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const dt = a.t !== undefined && b.t !== undefined ? Math.max(1, b.t - a.t) : 16;
      const speed = dist / dt; // page units a millisecond
      const pace = clamp(1.2 - speed * 0.45, 0.45, 1.2);
      const taper = Math.min(1, (index + 1) / 4, (count - index + 1) / 4);
      return round2(size * (0.3 + p) * pace * (0.35 + 0.65 * taper));
    }
    case 'calligraphy': {
      const nib = b.azimuth ?? a.azimuth ?? Math.PI / 4; // the nib's angle: the pen's when it says, else 45 degrees
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      return round2(size * (0.18 + 1.25 * Math.abs(Math.sin(angle - nib))) * (0.6 + 0.6 * p));
    }
    case 'watercolor': return round2(size * 2.2 * (0.8 + 0.4 * p));
    case 'crayon': return round2(size * 1.3 * (0.7 + 0.6 * p));
    case 'airbrush': return round2(size * 3.5 * (0.6 + 0.8 * p));
    case 'monoline': return size;
    case 'pencil': {
      const tilt = Math.max(a.tilt ?? 0, b.tilt ?? 0);
      return tilt > 0.45 ? round2(size * (1 + 3 * tilt) * (0.5 + 0.5 * p)) : null;
    }
    default: return null;
  }
}

// How a brush looks beyond its width: how see-through (alpha, on top of the stroke's opacity), how soft (blur, in
// page units), grainy or not, and whether overlapping strokes deepen (multiply, like real watercolour).
export function brushLook(stroke: Pick<Stroke, 'tool' | 'size'>): { alpha: number; blur: number; grain: boolean; multiply: boolean; ragged: boolean } {
  switch (stroke.tool) {
    case 'watercolor': return { alpha: 0.45, blur: round2(stroke.size * 0.25), grain: false, multiply: true, ragged: true };
    case 'airbrush': return { alpha: 0.32, blur: round2(stroke.size * 0.9), grain: false, multiply: false, ragged: false };
    case 'crayon': return { alpha: 0.92, blur: 0, grain: true, multiply: false, ragged: false };
    default: return { alpha: 1, blur: 0, grain: false, multiply: false, ragged: false };
  }
}
