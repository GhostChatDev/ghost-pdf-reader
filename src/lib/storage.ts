// Stable document key derived from content, not a random UUID.
// The same file re-opened in the same session produces the same key, so
// annotations and chat history can be matched to it.
export function documentKey(bytes: ArrayBuffer | { id?: string; file?: File | null }): string {
  if (!(bytes instanceof ArrayBuffer) && typeof bytes.id === 'string' && bytes.id.trim()) return bytes.id;
  const source = bytes instanceof ArrayBuffer ? bytes : bytes.file;
  const view = source instanceof ArrayBuffer ? new Uint8Array(source) : new Uint8Array(0);
  let hash = 5381;
  for (let i = 0; i < view.length; i++) hash = ((hash << 5) + hash + view[i]) >>> 0;
  return source && !(source instanceof ArrayBuffer) ? `${source.name}:${source.size}:${hash.toString(36)}` : hash.toString(36);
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
    const serialized = JSON.stringify(value);
    localStorage.setItem(key, serialized);
    sessionStorage.setItem(key, serialized);
  } catch { /* quota */ }
}

export function loadPageStrokes<T>(documentId: string, page: number, fallback: T): T {
  if (!documentId) return fallback;
  const pageKey = `${documentId}:${page}`;
  try {
    const perPageRaw = localStorage.getItem(`pipreader.drawings.${pageKey}`);
    if (perPageRaw) return JSON.parse(perPageRaw) as T;
  } catch { /* ignore */ }
  const all = localGet<Record<string, T>>(DRAWINGS_STORAGE_KEY, {});
  return all[pageKey] ?? fallback;
}

export function saveAllDrawings<T>(drawings: Record<string, T>): void {
  localSet(DRAWINGS_STORAGE_KEY, drawings);
  try {
    for (const [pageKey, strokes] of Object.entries(drawings)) {
      localStorage.setItem(`pipreader.drawings.${pageKey}`, JSON.stringify(strokes));
    }
  } catch { /* quota */ }
}


export type DrawingTool = 'select' | 'pen' | 'pencil' | 'marker' | 'highlighter' | 'eraser' | 'note';
export type PointerDevice = 'pen' | 'mouse' | 'touch';
export type StrokePoint = { x: number; y: number; pressure: number; pointerType?: PointerDevice };
export type Stroke = { id: string; tool: 'pen' | 'pencil' | 'marker' | 'highlighter' | 'note'; color: string; size: number; opacity: number; points: StrokePoint[]; noteText?: string; pointerType?: PointerDevice };

export function strokeSegmentWidth(stroke: Pick<Stroke, 'tool' | 'size' | 'pointerType'>, previous: StrokePoint, current: StrokePoint): number {
  const isStylus = stroke.pointerType === 'pen' || previous.pointerType === 'pen' || current.pointerType === 'pen';
  const pressureSensitive = (stroke.tool === 'pen' || stroke.tool === 'pencil') && (isStylus || (!stroke.pointerType && !previous.pointerType && !current.pointerType && (previous.pressure !== 0.5 || current.pressure !== 0.5)));
  if (!pressureSensitive) return stroke.size;
  const avgPressure = Math.max(0.05, Math.min(1, (previous.pressure + current.pressure) / 2));
  return Number((stroke.size * (0.45 + avgPressure * 1.15)).toFixed(2));
}

export function loadDrawings<T = Stroke[]>(): Record<string, T> {
  return localGet<Record<string, T>>(DRAWINGS_STORAGE_KEY, {});
}

export function saveDrawings<T = Stroke[]>(drawings: Record<string, T>): void {
  saveAllDrawings(drawings);
}

export type ChatMessage = { role: 'user' | 'assistant'; text: string; sources: { page: number }[] };
