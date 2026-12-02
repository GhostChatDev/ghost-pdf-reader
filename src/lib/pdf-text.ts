import type { ReaderDocument } from './documents';

// A big book used to sit on a blank screen while the text of all its pages was read (the owner, 1 Dec 2026: "its blank
// with 300 pages"). Now the book opens first, and the open book's text is read here, a few pages at a time, so the page
// stays smooth. Search, read aloud and Ask Pip get the whole text at once, when it's ready; until then they say so.
const reading = new WeakMap<ReaderDocument, Promise<void>>();
export function readText(doc: ReaderDocument, onProgress: () => void): Promise<void> {
  const pdf = doc.pdf;
  if (!pdf || doc.textPagesRead === undefined) return Promise.resolve();
  let read = reading.get(doc);
  if (!read) {
    read = (async () => {
      const parts: string[] = [];
      for (let n = 1; n <= pdf.numPages; n += 1) {
        const content = await (await pdf.getPage(n)).getTextContent();
        parts.push(`Page ${n}\n${content.items.map((item) => ('str' in item ? item.str : '')).join(' ')}\n\n`);
        if (n % 10 === 0 && n < pdf.numPages) { doc.textPagesRead = n; onProgress(); await new Promise((done) => setTimeout(done)); }
      }
      doc.text = parts.join('');
      delete doc.textPagesRead;
      onProgress();
    })();
    reading.set(doc, read);
  }
  return read;
}
