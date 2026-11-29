import { Trash2, X } from 'lucide-react';
import { describeAnnotation, type Annotation } from '../lib/annotations';
import '../annotations.css';

type Props = { items: Annotation[]; current: number; onJump: (annotation: Annotation) => void; onRemove: (id: string) => void; onClose: () => void };

const labels: Record<Annotation['kind'], string> = { highlight: 'Highlight', underline: 'Underline', strike: 'Strike', note: 'Note' };

// Side panel: every highlight and note of this file, in page order. Tapping one opens its page.
export function AnnotationPanel({ items, current, onJump, onRemove, onClose }: Props) {
  const sorted = [...items].sort((a, b) => a.page - b.page || a.created - b.created);
  return (
    <aside className="annotation-panel" aria-label="Highlights and notes" data-testid="annotation-panel">
      <header>
        <h2>Highlights and notes</h2>
        <button type="button" className="button quiet" aria-label="Close highlights and notes" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      </header>
      {sorted.length === 0
        ? <p className="ann-empty">Nothing yet. Select text and pick a colour, or press Add note and tap the page. Everything stays on this device.</p>
        : <ul>
          {sorted.map((a) => (
            <li key={a.id} className={a.page === current ? 'current' : ''}>
              <button type="button" className="ann-item" data-annotation-item={a.kind} onClick={() => onJump(a)}>
                <span className="ann-dot" style={{ background: a.color }} aria-hidden="true" />
                <span className="ann-meta">Page {a.page} · {labels[a.kind]}</span>
                <span className="ann-text">{describeAnnotation(a)}</span>
              </button>
              <button type="button" className="button quiet" aria-label={`Delete ${labels[a.kind].toLowerCase()} on page ${a.page}`} onClick={() => onRemove(a.id)}><Trash2 size={16} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>}
    </aside>
  );
}
