import { useEffect, useState } from 'react';
import { ListTree, X } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

type Entry = { title: string; page: number; depth: number };
type RawItem = { title: string; dest: string | unknown[] | null; items: RawItem[] };

// Turns a PDF outline destination into a 1-based page number, or 0 when it can't be resolved.
async function destinationPage(pdf: PDFDocumentProxy, dest: RawItem['dest']) {
  try {
    const explicit = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(explicit) || !explicit.length) return 0;
    const ref = explicit[0];
    if (typeof ref === 'number') return ref + 1;
    return (await pdf.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1;
  } catch { return 0; }
}

async function flatten(pdf: PDFDocumentProxy, items: RawItem[], depth: number, out: Entry[]) {
  for (const item of items) {
    if (out.length >= 300) return;
    const page = await destinationPage(pdf, item.dest);
    if (page) out.push({ title: item.title || 'Untitled', page, depth });
    if (item.items?.length && depth < 3) await flatten(pdf, item.items, depth + 1, out);
  }
}

export default function OutlinePanel({ pdf, current, onPage, onClose }: { pdf: PDFDocumentProxy; current: number; onPage: (page: number) => void; onClose: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const outline = (await pdf.getOutline().catch(() => null)) as RawItem[] | null;
      const out: Entry[] = [];
      if (outline) await flatten(pdf, outline, 0, out);
      if (alive) setEntries(out);
    })();
    return () => { alive = false; };
  }, [pdf]);

  return <section className="outline-panel" aria-label="Contents">
    <div className="outline-heading"><span><ListTree size={18} />Contents</span><button className="icon-button" onClick={onClose} aria-label="Close contents"><X size={18} /></button></div>
    {entries === null ? <p className="outline-note" role="status">Reading contents…</p>
      : entries.length === 0 ? <p className="outline-note">This PDF has no table of contents. Use the page box or search to move around.</p>
      : <ul>{entries.map((entry, index) => <li key={index}><button className={entry.page === current ? 'active' : ''} style={{ paddingLeft: 12 + entry.depth * 14 }} onClick={() => onPage(entry.page)}><span>{entry.title}</span><small>{entry.page}</small></button></li>)}</ul>}
  </section>;
}
