import { useCallback, useRef, useState } from 'react';

// Highlights, underlines, strike-throughs and sticky notes.
// They live only in this browser (localStorage), one list per file, and are never uploaded.
export type AnnotationKind = 'highlight' | 'underline' | 'strike' | 'note';
export type Rect = { x: number; y: number; w: number; h: number };
export type Annotation = {
  id: string; page: number; kind: AnnotationKind; color: string;
  /** Text boxes as 0..1 fractions of the page, so they stay put at any zoom. */
  rects: Rect[]; text: string; note: string; x: number; y: number; created: number;
};

export const HIGHLIGHT_COLORS = [
  { name: 'Yellow', value: '#FFD84D' }, { name: 'Green', value: '#7FD99A' },
  { name: 'Blue', value: '#7DBBFF' }, { name: 'Pink', value: '#FF9CC2' },
];
const KINDS: AnnotationKind[] = ['highlight', 'underline', 'strike', 'note'];
const prefix = 'pipreader:annotations:';

export function loadAnnotations(docKey: string): Annotation[] {
  try {
    const raw = localStorage.getItem(prefix + docKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((a): a is Annotation => !!a && typeof a.id === 'string' && typeof a.page === 'number' && KINDS.includes(a.kind) && Array.isArray(a.rects));
  } catch { return []; }
}

export function saveAnnotations(docKey: string, list: Annotation[]): void {
  try { localStorage.setItem(prefix + docKey, JSON.stringify(list)); } catch { /* storage full or blocked */ }
}

export function newAnnotationId(): string {
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Turns a text selection into page-relative boxes. `box` is the page's on-screen rectangle. */
export function rectsFromRange(range: Range, box: { left: number; top: number; width: number; height: number }): Rect[] {
  if (!box.width || !box.height) return [];
  const out: Rect[] = [];
  for (const r of Array.from(range.getClientRects())) {
    if (r.width < 2 || r.height < 2) continue;
    const x = clamp((r.left - box.left) / box.width); const y = clamp((r.top - box.top) / box.height);
    out.push({ x, y, w: clamp((r.right - box.left) / box.width) - x, h: clamp((r.bottom - box.top) / box.height) - y });
  }
  return out;
}

export function describeAnnotation(a: Annotation): string {
  if (a.kind === 'note') return a.note || 'Empty note';
  return a.text || 'Marked text';
}

export type AnnotationStore = {
  list: Annotation[];
  add: (a: Omit<Annotation, 'id' | 'created'>) => string;
  update: (id: string, patch: Partial<Annotation>) => void;
  remove: (id: string) => void;
};

/** The annotations of one file, loaded when the file changes and saved on every change. */
export function useAnnotations(docKey: string): AnnotationStore {
  const [state, setState] = useState(() => ({ key: docKey, list: docKey ? loadAnnotations(docKey) : [] }));
  if (state.key !== docKey) setState({ key: docKey, list: docKey ? loadAnnotations(docKey) : [] });
  const list = state.key === docKey ? state.list : [];
  const latest = useRef(list);
  latest.current = list;
  const commit = useCallback((next: Annotation[]) => {
    latest.current = next;
    setState({ key: docKey, list: next });
    if (docKey) saveAnnotations(docKey, next);
  }, [docKey]);
  const add = useCallback((a: Omit<Annotation, 'id' | 'created'>) => {
    const id = newAnnotationId();
    commit([...latest.current, { ...a, id, created: Date.now() }]);
    return id;
  }, [commit]);
  const update = useCallback((id: string, patch: Partial<Annotation>) => commit(latest.current.map((a) => a.id === id ? { ...a, ...patch } : a)), [commit]);
  const remove = useCallback((id: string) => commit(latest.current.filter((a) => a.id !== id)), [commit]);
  return { list, add, update, remove };
}
