import { useEffect, useRef } from 'react';
import { ArrowRight, FileText } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';
import { progressFor, recentFirst, timeAgo } from '../lib/progress';
import Mascot from './Mascot';
import './home-cards.css';

// The book's first page, small (a text file shows a page icon).
function FirstPage({ document }: { document: ReaderDocument }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!document.pdf) return;
    let alive = true;
    void document.pdf.getPage(1).then(async (page) => {
      const canvas = ref.current;
      if (!alive || !canvas) return;
      const viewport = page.getViewport({ scale: 0.22 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (context) await page.render({ canvas, canvasContext: context, viewport }).promise;
    }).catch(() => { /* no thumbnail: the card still works */ });
    return () => { alive = false; };
  }, [document.pdf]); // the PDF, not the card's copy of the document: drawn once
  return document.pdf ? <canvas ref={ref} className="journey-thumb" aria-hidden="true" /> : <div className="journey-thumb is-text" aria-hidden="true"><FileText size={34} /></div>;
}

// "Continue your reading journey" (the owner's mockups, 30 Nov 2026): the book read last, with its first page and Pip,
// when it was last read, how far you are, and Continue Reading; then the other books with how far each is.
export default function ContinueReading({ documents, onOpen }: { documents: ReaderDocument[]; onOpen: (id: string) => void }) {
  const [first, ...rest] = recentFirst(documents);
  if (!first) return null;
  const progress = progressFor(first); // none for a text file
  const when = timeAgo(first.openedAt);
  return <section className="journey" aria-label="Continue your reading journey">
    <h2>Continue your reading journey</h2>
    <article className="journey-hero">
      <div className="journey-art"><FirstPage document={first} /><Mascot compact reading /></div>
      <h3>{first.name}</h3>
      {when && <p className="journey-when"><b>Last read:</b> {when}</p>}
      {progress ? <>
        <div className="journey-bar" role="progressbar" aria-label={`${first.name}: ${progress.label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}><span style={{ width: `${progress.percent}%` }} /></div>
        <p className="journey-pages">{progress.pages}</p>
      </> : <p className="journey-pages">Text document</p>}
      <button className="button quiet journey-continue" onClick={() => onOpen(first.id)}>Continue Reading</button>
    </article>
    {rest.length > 0 && <ul className="journey-list">
      {rest.slice(0, 5).map((doc) => <li key={doc.id}><button onClick={() => onOpen(doc.id)}><span className="journey-name">{doc.name}</span><span className="journey-done">({progressFor(doc)?.label ?? 'Text'})</span><ArrowRight size={16} /></button></li>)}
    </ul>}
  </section>;
}
