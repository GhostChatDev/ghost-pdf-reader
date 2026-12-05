import type { ReaderDocument } from './documents';

// A big book used to sit on a blank screen while the text of all its pages was read (the owner, 1 Dec 2026: "its blank
// with 300 pages"). Now the book opens first, and the open book's text is read here, a few pages at a time, so the page
// stays smooth. Search, read aloud and Ask Pip get the whole text at once, when it's ready; until then they say so.
// Turning a page makes a new copy of the book ({ ...doc, lastPage }) with the same pdf, so a reading belongs to the pdf
// and every copy of the book hears how far it got, instead of each copy reading all the pages again.
type Reading = { docs: Set<ReaderDocument>; read: Promise<void>; n: number; text?: string };
const readings = new WeakMap<object, Reading>();
export function readText(doc: ReaderDocument, onProgress: () => void): Promise<void> {
  const pdf = doc.pdf;
  if (!pdf || doc.textPagesRead === undefined) return Promise.resolve();
  const show = (r: Reading) => r.docs.forEach((d) => { if (r.text === undefined) d.textPagesRead = r.n; else { d.text = r.text; delete d.textPagesRead; } });
  let reading = readings.get(pdf);
  if (!reading) {
    const r: Reading = { docs: new Set(), n: 0, read: Promise.resolve() };
    r.read = (async () => {
      const parts: string[] = [];
      for (let n = 1; n <= pdf.numPages; n += 1) {
        const content = await (await pdf.getPage(n)).getTextContent();
        parts.push(`Page ${n}\n${content.items.map((item) => ('str' in item ? item.str : '')).join(' ')}\n\n`);
        if (n % 10 === 0 && n < pdf.numPages) { r.n = n; show(r); onProgress(); await new Promise((done) => setTimeout(done)); }
      }
      r.text = parts.join('');
      show(r);
      r.docs.clear();
      onProgress();
    })();
    readings.set(pdf, reading = r);
  }
  if (reading.text === undefined) reading.docs.add(doc);
  show({ ...reading, docs: new Set([doc]) });
  return reading.read;
}
