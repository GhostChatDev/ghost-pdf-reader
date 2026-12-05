// Stable document key derived from content, not a random UUID.
// The same file re-opened in the same session produces the same key, so
// annotations and chat history can be matched to it.
export function documentKey(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let hash = 5381;
  for (let i = 0; i < view.length; i++) hash = ((hash << 5) + hash + view[i]) >>> 0;
  return hash.toString(36);
}

// Session-scoped storage helpers. Data lives only for the lifetime of this tab,
// matching the privacy notice that files are not retained after the tab closes.
export function sessionGet<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}

export function sessionSet(key: string, value: unknown): void {
  try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* quota */ }
}

// Persistent on-device storage helpers for per-file, per-page drawings.
// Drawings stay on the device across app restarts and tabs without leaving the device.
export const DRAWINGS_STORAGE_KEY = 'pipreader.drawingsByDocument';

export function localGet<T>(key: string, fallback: T): T {
  try {
    const localRaw = localStorage.getItem(key);
    if (localRaw) return JSON.parse(localRaw) as T;
    const sessionRaw = sessionStorage.getItem(key);
    if (sessionRaw) return JSON.parse(sessionRaw) as T;
    return fallback;
  } catch { return fallback; }
}

export function localSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* quota */ }
}

export function loadDrawings<T = Stroke[]>(): Record<string, T> {
  return localGet<Record<string, T>>(DRAWINGS_STORAGE_KEY, {});
}

export function savePageDrawings<T = Stroke[]>(pageKey: string, strokes: T): Record<string, T> {
  if (!pageKey) return loadDrawings<T>();
  const latest = loadDrawings<T>();
  const merged = { ...latest, [pageKey]: strokes };
  localSet(DRAWINGS_STORAGE_KEY, merged);
  return merged;
}

export function saveDrawings<T = Stroke[]>(drawings: Record<string, T>): Record<string, T> {
  const latest = loadDrawings<T>();
  const merged = { ...latest, ...drawings };
  localSet(DRAWINGS_STORAGE_KEY, merged);
  return merged;
}


// The classic tools, then PipReader's own brushes (lib/brushes.ts).
export type DrawingTool = 'select' | 'pick' | 'pen' | 'pencil' | 'marker' | 'highlighter' | 'eraser' | 'note' | 'fountain' | 'calligraphy' | 'watercolor' | 'crayon' | 'airbrush' | 'monoline';
export type PointerDevice = 'pen' | 'mouse' | 'touch';
// tilt: 0 a pen held upright, 1 flat on the page; azimuth: the way it leans (radians); t: when (ms). Kept where the pen
// reports them (tilt and azimuth: S Pen, Apple Pencil): the brushes shade and turn their nib with them.
export type StrokePoint = { x: number; y: number; pressure: number; pointerType?: PointerDevice; tilt?: number; azimuth?: number; t?: number };
export type Stroke = { id: string; tool: 'pen' | 'pencil' | 'marker' | 'highlighter' | 'note' | 'fountain' | 'calligraphy' | 'watercolor' | 'crayon' | 'airbrush' | 'monoline'; color: string; size: number; opacity: number; points: StrokePoint[]; noteText?: string; pointerType?: PointerDevice; layer?: string /* lib/layers.ts: none = Layer 1 */; group?: string /* one paste (lib/clipboard.ts): undone and redone together */;
  unit?: 'page' /* points and size in page units (the page at 100%, as the exports draw it); none: screen pixels at the zoom it was drawn at (before 30 Nov 2026) */ };

// How many lines at the end of a list go back (Undo) or come back (Redo) together: one line, or a whole paste (its
// lines share a group, lib/clipboard.ts).
export function lastRun(list: Stroke[]) { const g = list[list.length - 1]?.group; let n = 1; while (g && list[list.length - 1 - n]?.group === g) n += 1; return n; }

// Lines kept the old way (screen pixels of the zoom they were drawn at) slid across the page at every zoom step. Pinned
// once into page units where they show now (drawn at `scale`, the page's screen pixels per page unit); lines already in
// page units are left as they are.
export function toPageUnits(strokes: Stroke[], scale: number): Stroke[] {
  if (!(scale > 0)) return strokes;
  return strokes.map((stroke) => stroke.unit === 'page' ? stroke : {
    ...stroke, unit: 'page' as const, size: stroke.size / scale,
    points: stroke.points.map((p) => ({ ...p, x: p.x / scale, y: p.y / scale })),
  });
}

export function strokeSegmentWidth(stroke: Pick<Stroke, 'tool' | 'size' | 'pointerType'>, previous: StrokePoint, current: StrokePoint): number {
  const isStylus = stroke.pointerType === 'pen' || previous.pointerType === 'pen' || current.pointerType === 'pen';
  const pressureSensitive = (stroke.tool === 'pen' || stroke.tool === 'pencil') && (isStylus || (!stroke.pointerType && !previous.pointerType && !current.pointerType && (previous.pressure !== 0.5 || current.pressure !== 0.5)));
  if (!pressureSensitive) return stroke.size;
  const avgPressure = Math.max(0.05, Math.min(1, (previous.pressure + current.pressure) / 2));
  return Number((stroke.size * (0.45 + avgPressure * 1.15)).toFixed(2));
}

// Pure state-machine engine powering DrawingLayer pointer events (1-finger/stylus draw,
// 2-finger pinch-to-zoom and drag-to-scroll without leaving a mark, and stylus palm rejection).
export type DrawingEngineState = {
  draft: Stroke | null;
  erased: Set<string>;
  drawing: boolean;
  activePointerId: number | null;
  stylusActiveUntil: number;
  activeStylusPointers: Set<number>;
  touchPoints: Map<number, { clientX: number; clientY: number }>;
  pinchState: { dist: number; midX: number; midY: number } | null;
  isGesture: boolean;
  strokeTool: DrawingTool | null; // this part of the stroke's tool: the eraser while the pen's side button is held
  // The side button followed while the pen is down (pickTool): when this part began, whether a button change began it,
  // and the page's lines once a part was kept mid-line (the drawing layer may not show them yet).
  strokeAt: number; switched: boolean; kept: Stroke[] | null;
  // Two fingers draw (Settings, "two fingers move the page" off): each extra finger's own line or rubbing, and what
  // fingers already lifted left, kept until the last finger lifts (a two-finger tap then undoes instead).
  extra: Map<number, { draft: Stroke | null; erased: Set<string>; tool: DrawingTool }>;
  pending: { drafts: Stroke[]; erased: Set<string> } | null;
  firstTouchAt: number;
  tap: { at: number; moved: boolean; most: number; starts: Map<number, { clientX: number; clientY: number }> } | null;
};

// A pen (S Pen, Apple Pencil) has touched the page this visit: from then on a finger never draws, it moves the page
// (two fingers zoom), like Procreate, so a resting palm or a scrolling finger can't leave a mark.
export const penMemory = { seen: false };
// The S Pen's side (barrel) button, or a pen turned to its eraser end: erase while it's held.
const erasing = (buttons?: number) => Boolean(buttons && (buttons & 2 || buttons & 32));
const SWITCH_MS = 150; // a pen part shorter than this, next to a button change, was never meant (a dab or a tail)

export function createDrawingEngineState(): DrawingEngineState {
  return {
    strokeTool: null, strokeAt: 0, switched: false, kept: null,
    draft: null,
    erased: new Set(),
    drawing: false,
    activePointerId: null,
    stylusActiveUntil: 0,
    activeStylusPointers: new Set(),
    touchPoints: new Map(),
    pinchState: null,
    isGesture: false,
    extra: new Map(),
    pending: null,
    firstTouchAt: 0,
    tap: null,
  };
}

// What to show while fingers are still down: the lines being drawn and what is being rubbed out (DrawingLayer).
export function liveMarks(state: DrawingEngineState): { drafts: Stroke[]; erased: Set<string> } {
  const drafts: Stroke[] = [...(state.pending?.drafts ?? [])];
  const erased = new Set([...state.erased, ...(state.pending?.erased ?? [])]);
  if (state.draft) drafts.push(state.draft);
  for (const one of state.extra.values()) { if (one.draft) drafts.push(one.draft); one.erased.forEach((id) => erased.add(id)); }
  return { drafts, erased };
}

export function normalizePointerType(raw: string, pressure: number): PointerDevice {
  if (raw === 'pen') return 'pen';
  if (raw === 'touch') return 'touch';
  if (raw === 'mouse') return pressure > 0 && pressure !== 0.5 && pressure !== 1 ? 'pen' : 'mouse';
  return pressure > 0 && pressure !== 0.5 ? 'pen' : 'mouse';
}

export type DrawingPointerEventInput = {
  pointerId: number;
  pointerType: string;
  pressure: number;
  clientX: number;
  clientY: number;
  box?: { left: number; top: number; width: number; height: number };
  now?: number;
  buttons?: number; // PointerEvent.buttons: 2 the pen's side button, 32 its eraser end
  tiltX?: number; tiltY?: number; altitudeAngle?: number; azimuthAngle?: number; // how the pen is held, where reported
};

export type DrawingEngineConfig = {
  width: number;
  height: number;
  tool: DrawingTool;
  color: string;
  size: number;
  opacity: number;
  strokes: Stroke[];
  onChange: (strokes: Stroke[]) => void;
  onPinchZoom?: (scaleRatio: number) => void;
  onTwoFingerPan?: (dx: number, dy: number) => void;
  askNote?: (at: StrokePoint) => void; // the note tool: open PipReader's own note box for a note here (noteStroke makes it)
  onUndo?: () => void; // a two-finger tap
  hitRadius?: number; // the eraser's reach in page units (12 screen pixels at the zoom shown)
  // Settings (lib/settings.ts). Left out: on, as PipReader always worked.
  fingerDraws?: boolean; penOnlyAfterPen?: boolean; twoFingerMove?: boolean; twoFingerUndo?: boolean; pressure?: boolean; sideButtonErases?: boolean;
};

// A finger moves the page instead of drawing: "Draw with a finger" is off, or a pen has touched (and that setting is on).
const fingerMoves = (cfg: DrawingEngineConfig) => cfg.fingerDraws === false || (penMemory.seen && cfg.penOnlyAfterPen !== false);
// Two fingers each draw their own line ("Two fingers move and zoom the page" off), when fingers draw at all.
const twoDraw = (cfg: DrawingEngineConfig) => cfg.twoFingerMove === false && !fingerMoves(cfg);
const TAP_MS = 300; // two fingers down and up within this, both still: a tap
const TAP_TOGETHER_MS = 200; // and the second came down this soon after the first
const TAP_SLOP = 10;

function getTwoTouches(touchPoints: Map<number, { clientX: number; clientY: number }>) {
  const pts = Array.from(touchPoints.values());
  if (pts.length < 2) return null;
  const [a, b] = pts;
  return {
    dist: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
    midX: (a.clientX + b.clientX) / 2,
    midY: (a.clientY + b.clientY) / 2,
  };
}

function toStrokePoint(ev: DrawingPointerEventInput, pType: PointerDevice, width: number, height: number, usePressure = true): StrokePoint {
  const box = ev.box ?? { left: 0, top: 0, width, height };
  const safeW = box.width || width || 1;
  const safeH = box.height || height || 1;
  const pressure = pType === 'pen' && usePressure ? (ev.pressure > 0 ? ev.pressure : 0.5) : 0.5;
  const point: StrokePoint = {
    x: (ev.clientX - box.left) * width / safeW,
    y: (ev.clientY - box.top) * height / safeH,
    pressure,
    pointerType: pType,
    t: Math.round(ev.now ?? Date.now()),
  };
  if (pType === 'pen') Object.assign(point, penAngle(ev));
  return point;
}

// The eraser's reach: 12 screen pixels (hitRadius, in page units, from the drawing layer), or the line's own width.
// How the pen is held, from its tilt (degrees, each way) or else its altitude and azimuth (radians): nothing when it's
// upright or the device doesn't say.
function penAngle(ev: DrawingPointerEventInput): { tilt?: number; azimuth?: number } {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const tx = ev.tiltX ?? 0, ty = ev.tiltY ?? 0;
  if (tx || ty) return { tilt: r2(Math.min(1, Math.hypot(tx, ty) / 90)), azimuth: r2(Math.atan2(ty, tx)) };
  if (typeof ev.altitudeAngle === 'number' && ev.altitudeAngle < Math.PI / 2 - 0.01) {
    return { tilt: r2(1 - ev.altitudeAngle / (Math.PI / 2)), ...(typeof ev.azimuthAngle === 'number' ? { azimuth: r2(ev.azimuthAngle) } : {}) };
  }
  return {};
}

function nearStroke(p: StrokePoint, stroke: Stroke, reach = 12) {
  const radius = Math.max(reach, stroke.size);
  return stroke.points.some((item) => Math.hypot(item.x - p.x, item.y - p.y) <= radius);
}

function cancelActiveStroke(state: DrawingEngineState) {
  state.drawing = false;
  state.activePointerId = null;
  state.draft = null;
  state.erased = new Set();
  state.strokeTool = null;
  state.kept = null;
}

function newDraft(tool: DrawingTool, p: StrokePoint, pType: PointerDevice, cfg: DrawingEngineConfig): Stroke {
  const baseSize = tool === 'pencil' ? Math.max(2, cfg.size * 0.6) : tool === 'marker' ? cfg.size * 1.5 : cfg.size;
  return { id: crypto.randomUUID(), tool: tool as Stroke['tool'], color: cfg.color, size: baseSize, opacity: tool === 'pencil' ? cfg.opacity * 0.7 : cfg.opacity, points: [p], pointerType: pType, unit: 'page' };
}

// A sticky note at `at` saying `text` (trimmed), in the picked colour; none for a blank one (Cancel leaves nothing).
export function noteStroke(at: StrokePoint, text: string, look: Pick<Stroke, 'color' | 'size' | 'opacity'>): Stroke | null {
  const noteText = text.trim();
  if (!noteText) return null;
  return { id: crypto.randomUUID(), tool: 'note', color: look.color, size: look.size, opacity: look.opacity, points: [at], noteText, pointerType: at.pointerType, unit: 'page' };
}

export function handleDrawingPointerDown(
  state: DrawingEngineState,
  ev: DrawingPointerEventInput,
  cfg: DrawingEngineConfig
): { prevented: boolean; captured: boolean } {
  if (cfg.tool === 'select' || cfg.tool === 'pick') return { prevented: false, captured: false }; // Pick: PickLayer's own
  const pType = normalizePointerType(ev.pointerType, ev.pressure);
  const now = ev.now ?? Date.now();
  if (pType === 'pen') {
    penMemory.seen = true;
    state.activeStylusPointers.add(ev.pointerId);
    state.stylusActiveUntil = now + 800;
    if (state.drawing && state.activePointerId !== null && state.activePointerId !== ev.pointerId) {
      cancelActiveStroke(state);
    }
    state.touchPoints.clear();
    state.pinchState = null;
    state.isGesture = false;
  } else if (pType === 'touch') {
    if (state.activeStylusPointers.size > 0 || now < state.stylusActiveUntil) {
      return { prevented: true, captured: false };
    }
    state.touchPoints.set(ev.pointerId, { clientX: ev.clientX, clientY: ev.clientY });
    if (state.touchPoints.size === 1) { state.firstTouchAt = now; state.tap = null; }
    if (state.touchPoints.size === 2 && now - state.firstTouchAt <= TAP_TOGETHER_MS) state.tap = { at: now, moved: false, most: 2, starts: new Map(state.touchPoints) };
    if (state.tap) state.tap.most = Math.max(state.tap.most, state.touchPoints.size);
    if (state.touchPoints.size >= 2 && twoDraw(cfg)) {
      // This finger draws (or rubs out) on its own; the first finger keeps its line.
      state.pending ??= { drafts: [], erased: new Set() };
      const p = toStrokePoint(ev, pType, cfg.width, cfg.height);
      const tool = cfg.tool === 'note' ? 'pen' : cfg.tool;
      state.extra.set(ev.pointerId, tool === 'eraser'
        ? { tool, draft: null, erased: new Set(cfg.strokes.filter((s) => nearStroke(p, s, cfg.hitRadius)).map((s) => s.id)) }
        : { tool, erased: new Set(), draft: newDraft(tool, p, pType, cfg) });
      return { prevented: true, captured: true };
    }
    if (state.touchPoints.size >= 2) {
      state.isGesture = true;
      cancelActiveStroke(state);
      state.pinchState = getTwoTouches(state.touchPoints);
      return { prevented: true, captured: true };
    }
    if (state.isGesture) return { prevented: false, captured: false };
    if (fingerMoves(cfg)) return { prevented: true, captured: true }; // a finger moves the page (handleDrawingPointerMove)
  }
  const tool = pickTool(pType, ev.buttons, cfg);
  state.strokeTool = tool;
  state.strokeAt = now;
  state.switched = false;
  state.kept = null;
  state.drawing = true;
  state.activePointerId = ev.pointerId;
  const p = toStrokePoint(ev, pType, cfg.width, cfg.height, cfg.pressure !== false);
  if (tool === 'eraser') {
    state.erased = new Set(cfg.strokes.filter((s) => nearStroke(p, s, cfg.hitRadius)).map((s) => s.id));
  } else if (tool === 'note') {
    // Never the browser's prompt: in the Android app it said "The page at reader.ghostchat.tech says" (30 Nov 2026).
    state.drawing = false;
    state.activePointerId = null;
    cfg.askNote?.(p);
  } else {
    state.draft = newDraft(tool, p, pType, cfg);
  }
  return { prevented: true, captured: true };
}

export function handleDrawingPointerMove(
  state: DrawingEngineState,
  ev: DrawingPointerEventInput,
  cfg: DrawingEngineConfig
): { prevented: boolean; panDelta?: { dx: number; dy: number }; scroll?: { dx: number; dy: number } } {
  const pType = normalizePointerType(ev.pointerType, ev.pressure);
  const now = ev.now ?? Date.now();
  if (pType === 'pen') {
    // Only a pen touching the screen counts: a hovering one (no pressure, no button) never holds fingers off.
    if (ev.pressure > 0 || ((ev.buttons ?? 0) & 1)) state.stylusActiveUntil = now + 800;
  } else if (pType === 'touch') {
    if (state.activeStylusPointers.size > 0 || now < state.stylusActiveUntil) return { prevented: false };
    const before = state.touchPoints.get(ev.pointerId);
    if (before) {
      state.touchPoints.set(ev.pointerId, { clientX: ev.clientX, clientY: ev.clientY });
    }
    const start = state.tap?.starts.get(ev.pointerId);
    if (state.tap && start && Math.hypot(ev.clientX - start.clientX, ev.clientY - start.clientY) > TAP_SLOP) state.tap.moved = true;
    const one = state.extra.get(ev.pointerId); // a second finger drawing its own line (two fingers draw)
    if (one) {
      const p = toStrokePoint(ev, pType, cfg.width, cfg.height);
      if (one.tool === 'eraser') cfg.strokes.forEach((s) => { if (nearStroke(p, s, cfg.hitRadius)) one.erased.add(s.id); });
      else if (one.draft) one.draft = { ...one.draft, points: [...one.draft.points, p] };
      return { prevented: true };
    }
    // A finger that doesn't draw (since a pen touched, or "Draw with a finger" off) moves the page by `scroll`.
    if (fingerMoves(cfg) && before && state.touchPoints.size === 1 && !state.isGesture) {
      return { prevented: true, scroll: { dx: ev.clientX - before.clientX, dy: ev.clientY - before.clientY } };
    }
    if (state.touchPoints.size >= 2 && !twoDraw(cfg)) {
      if (state.drawing) cancelActiveStroke(state);
      state.isGesture = true;
      const nextPinch = getTwoTouches(state.touchPoints);
      const prevPinch = state.pinchState;
      let panDelta: { dx: number; dy: number } | undefined;
      if (nextPinch && prevPinch) {
        const dx = nextPinch.midX - prevPinch.midX;
        const dy = nextPinch.midY - prevPinch.midY;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          cfg.onTwoFingerPan?.(dx, dy);
          panDelta = { dx, dy };
        }
        if (prevPinch.dist > 8 && nextPinch.dist > 8) {
          const ratio = nextPinch.dist / prevPinch.dist;
          if (Math.abs(ratio - 1) > 0.015) {
            cfg.onPinchZoom?.(ratio);
            state.pinchState = nextPinch;
            return { prevented: true, panDelta };
          }
        }
        state.pinchState = { ...prevPinch, midX: nextPinch.midX, midY: nextPinch.midY };
      } else if (nextPinch) {
        state.pinchState = nextPinch;
      }
      return { prevented: true, panDelta };
    }
    if (state.isGesture) return { prevented: false };
  }
  if (!state.drawing || (state.activePointerId !== null && ev.pointerId !== state.activePointerId)) return { prevented: false };
  const p = toStrokePoint(ev, pType, cfg.width, cfg.height, cfg.pressure !== false);
  const tool = pickTool(pType, ev.buttons, cfg);
  if (state.strokeTool && tool !== state.strokeTool) switchTool(state, tool, p, pType, cfg, now);
  if ((state.strokeTool ?? cfg.tool) === 'eraser') {
    const hits = (state.kept ?? cfg.strokes).filter((s) => !state.erased.has(s.id) && nearStroke(p, s, cfg.hitRadius)).map((s) => s.id);
    if (hits.length) state.erased = new Set([...state.erased, ...hits]);
  } else if (state.draft) {
    state.draft = { ...state.draft, points: [...state.draft.points, p] };
  }
  return { prevented: false };
}

export function handleDrawingPointerUp(
  state: DrawingEngineState,
  ev: DrawingPointerEventInput,
  cfg: DrawingEngineConfig
): void {
  const pType = normalizePointerType(ev.pointerType, ev.pressure);
  const now = ev.now ?? Date.now();
  if (pType === 'pen') {
    state.activeStylusPointers.delete(ev.pointerId);
    state.stylusActiveUntil = now + 800;
  } else if (pType === 'touch') {
    state.touchPoints.delete(ev.pointerId);
    if (state.touchPoints.size < 2) state.pinchState = null;
    const one = state.extra.get(ev.pointerId);
    if (one) {
      state.extra.delete(ev.pointerId);
      if (one.draft) state.pending?.drafts.push(one.draft);
      one.erased.forEach((id) => state.pending?.erased.add(id));
    } else if (state.pending && state.drawing && ev.pointerId === state.activePointerId) {
      // The first finger lifted while another still draws: kept with the rest until the last finger lifts.
      if (state.draft) state.pending.drafts.push(state.draft);
      state.erased.forEach((id) => state.pending?.erased.add(id));
      cancelActiveStroke(state);
    }
    if (state.touchPoints.size === 0) {
      const tap = state.tap;
      const held = state.pending;
      state.tap = null;
      state.pending = null;
      // Two fingers tapped (down together, up quickly, still): undo, like Procreate. Nothing they touched is kept.
      if (tap && !tap.moved && tap.most === 2 && now - tap.at <= TAP_MS && cfg.twoFingerUndo !== false) {
        cancelActiveStroke(state);
        state.extra.clear();
        state.isGesture = false;
        cfg.onUndo?.();
        return;
      }
      if (held) {
        const kept = cfg.strokes.filter((s) => !held.erased.has(s.id));
        const drawn = held.drafts.filter((d) => d.points.length > 1);
        if (drawn.length || kept.length !== cfg.strokes.length) cfg.onChange([...kept, ...drawn]);
        return;
      }
    }
    if (one) return;
    if (state.isGesture) {
      if (state.touchPoints.size === 0) state.isGesture = false;
      cancelActiveStroke(state);
      return;
    }
  }
  if (!state.drawing || (state.activePointerId !== null && ev.pointerId !== state.activePointerId)) return;
  state.drawing = false;
  state.activePointerId = null;
  const lines = state.kept ?? cfg.strokes;
  const tail = state.switched && now - state.strokeAt < SWITCH_MS; // the button let go just before lifting
  if ((state.strokeTool ?? cfg.tool) === 'eraser') {
    cfg.onChange(lines.filter((s) => !state.erased.has(s.id)));
  } else if (state.draft && state.draft.points.length > 1 && !tail) {
    cfg.onChange([...lines, state.draft]);
  }
  state.draft = null;
  state.erased = new Set();
  state.strokeTool = null;
  state.kept = null;
}

// The tool for this moment of the stroke: the eraser while a pen's side button (or its eraser end) is held, if
// Settings' "Pen side button erases" is on; else the picked tool.
function pickTool(pType: PointerDevice, buttons: number | undefined, cfg: DrawingEngineConfig): DrawingTool {
  return pType === 'pen' && cfg.sideButtonErases !== false && erasing(buttons) ? 'eraser' : cfg.tool;
}

// The button changed while the pen is down (the owner, 30 Nov 2026: "pressing the button on s pen it doesnt erase";
// the tool was picked once, at the touch). What this part did is kept (a pen part under SWITCH_MS is dropped: the
// button was meant from the touch), then a new part starts here with the other tool.
function switchTool(state: DrawingEngineState, tool: DrawingTool, p: StrokePoint, pType: PointerDevice, cfg: DrawingEngineConfig, now: number) {
  const lines = state.kept ?? cfg.strokes;
  let next: Stroke[] | null = null;
  if (state.strokeTool === 'eraser') next = state.erased.size ? lines.filter((s) => !state.erased.has(s.id)) : null;
  else if (state.draft && state.draft.points.length > 1 && now - state.strokeAt >= SWITCH_MS) next = [...lines, state.draft];
  if (next) { cfg.onChange(next); state.kept = next; }
  state.strokeTool = tool;
  state.strokeAt = now;
  state.switched = true;
  state.erased = tool === 'eraser' ? new Set((state.kept ?? cfg.strokes).filter((s) => nearStroke(p, s, cfg.hitRadius)).map((s) => s.id)) : new Set();
  // The sticky note isn't a line: let go with it picked, the rest of the touch leaves nothing (no blank note).
  state.draft = tool === 'eraser' || tool === 'note' ? null : newDraft(tool, p, pType, cfg);
}

export type ChatMessage = { role: 'user' | 'assistant'; text: string; sources: { page: number }[] };
