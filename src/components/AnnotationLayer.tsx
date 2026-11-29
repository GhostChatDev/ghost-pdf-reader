import { StickyNote, Strikethrough, Underline, Highlighter, Trash2 } from 'lucide-react';
import { HIGHLIGHT_COLORS, type Annotation, type AnnotationKind, type Rect } from '../lib/annotations';
import '../annotations.css';

type LayerProps = {
  page: number; items: Annotation[]; noteMode: boolean; openId: string;
  onOpen: (id: string) => void; onAddNote: (x: number, y: number) => void;
  onChangeNote: (id: string, note: string) => void; onRemove: (id: string) => void;
};

// Sits on top of one page: marks over selected text, sticky-note pins, and the click-to-place surface.
export function AnnotationLayer({ page, items, noteMode, openId, onOpen, onAddNote, onChangeNote, onRemove }: LayerProps) {
  const here = items.filter((a) => a.page === page);
  return (
    <div className={`annotation-layer ${noteMode ? 'placing' : ''}`} data-testid="annotation-layer" data-page={page}
      onClick={(event) => {
        if (!noteMode || event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (box.width && box.height) onAddNote((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
      }}>
      {here.filter((a) => a.kind !== 'note').map((a) => a.rects.map((r: Rect, i: number) => (
        <span key={`${a.id}-${i}`} className={`ann-mark ann-${a.kind}`} data-annotation={a.kind} data-annotation-id={a.id}
          style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, ['--c' as string]: a.color }} />
      )))}
      {here.filter((a) => a.kind === 'note').map((a) => (
        <div key={a.id} className="ann-note" style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%` }}>
          <button type="button" className="ann-pin" data-annotation="note" data-annotation-id={a.id} style={{ ['--c' as string]: a.color }}
            aria-label={`Sticky note: ${a.note || 'empty'}`} aria-expanded={openId === a.id} onClick={() => onOpen(openId === a.id ? '' : a.id)}>
            <StickyNote size={18} aria-hidden="true" />
          </button>
          {openId === a.id && (
            <div className="ann-editor" role="dialog" aria-label="Edit sticky note">
              <label htmlFor={`note-${a.id}`}>Note</label>
              <textarea id={`note-${a.id}`} value={a.note} autoFocus rows={4} placeholder="Write a note" onChange={(event) => onChangeNote(a.id, event.target.value)} />
              <div className="ann-editor-actions">
                <button type="button" className="button quiet" onClick={() => onOpen('')}>Done</button>
                <button type="button" className="button quiet" aria-label="Delete note" onClick={() => { onRemove(a.id); onOpen(''); }}><Trash2 size={16} aria-hidden="true" /></button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

type BarProps = {
  hasSelection: boolean; noteMode: boolean;
  onMark: (kind: Exclude<AnnotationKind, 'note'>, color: string) => void; onNoteMode: (on: boolean) => void;
};

// Buttons shown above a page: mark the selected text (4 colours, underline, strike) or place a sticky note.
export function AnnotationBar({ hasSelection, noteMode, onMark, onNoteMode }: BarProps) {
  return (
    <div className="annotation-bar" role="group" aria-label="Highlight and notes">
      {HIGHLIGHT_COLORS.map((c) => (
        <button key={c.value} type="button" className="swatch" disabled={!hasSelection} aria-label={`Highlight ${c.name}`} title={`Highlight ${c.name}`}
          style={{ background: c.value }} onClick={() => onMark('highlight', c.value)}><Highlighter size={14} aria-hidden="true" /></button>
      ))}
      <button type="button" className="button quiet" disabled={!hasSelection} aria-label="Underline selection" onClick={() => onMark('underline', HIGHLIGHT_COLORS[2].value)}><Underline size={16} aria-hidden="true" /></button>
      <button type="button" className="button quiet" disabled={!hasSelection} aria-label="Strike through selection" onClick={() => onMark('strike', HIGHLIGHT_COLORS[3].value)}><Strikethrough size={16} aria-hidden="true" /></button>
      <button type="button" className={`button quiet ${noteMode ? 'is-on' : ''}`} aria-pressed={noteMode} onClick={() => onNoteMode(!noteMode)}><StickyNote size={16} aria-hidden="true" /> Add note</button>
    </div>
  );
}
