// Big books (the owner, 1 Dec 2026: "some pdf or books cant see the text inside. its blank with 300 pages.. must read
// all files inside.. and optimize it"). Opening a PDF used to read the text of every page before page 1 could show, so a
// 300-page book sat on a blank screen. Now the book opens at once and its text is read afterwards, in the background,
// for search, read aloud and Ask Pip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// documents.ts is written for the browser build: in Node, its pdf.js comes from the legacy build and the worker's
// "?url" import becomes the worker file's address.
const legacy = new URL('../node_modules/pdfjs-dist/legacy/build/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'pdfjs-dist') return { url: new URL('pdf.mjs', legacy).href, shortCircuit: true };
    if (specifier.endsWith('?url')) return { url: `data:text/javascript,export default ${JSON.stringify(new URL('pdf.worker.mjs', legacy).href)}`, shortCircuit: true };
    // Vite finds './storage' as './storage.ts'.
    if (specifier.startsWith('./') && !/\.\w+$/.test(specifier) && context.parentURL?.endsWith('.ts')) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
// documents.ts now builds the pdf.js side-file addresses from the page's address (pdf-setup.ts, "Blank books"): Node has no
// page, so the test gives it one. Only the address changes; every assertion below runs the real code.
globalThis.document ??= { baseURI: 'http://localhost/' };
const documents = await import('../src/lib/documents.ts');
const { readText } = await import('../src/lib/pdf-text.ts').catch(() => ({}));

// A plain 300-page book, one line of text per page.
function book(pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  for (let n = 1; n <= pages; n += 1) {
    const content = `BT /F1 12 Tf 72 720 Td (Chapter ${n}: the words on page ${n}.) Tj ET`;
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length} 0 R >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`;
  let out = '%PDF-1.7\n';
  const offsets = objects.map((body, i) => { const at = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new File([Buffer.from(out, 'latin1')], 'book-300.pdf', { type: 'application/pdf' });
}

test('a 300-page book opens before the text of page 300 is read, and its text follows', async () => {
  const file = book(300);
  await (await documents.parseDocument(book(1))).pdf.destroy(); // the PDF engine loads once, before the clock starts
  const started = performance.now();
  const doc = await documents.parseDocument(file);
  const opened = Math.round(performance.now() - started);
  assert.equal(doc.pageCount, 300);
  assert.ok(!doc.text.includes('page 300.'), 'the book opens without waiting for the text of its last page');
  assert.equal(typeof readText, 'function', 'lib/pdf-text.ts reads the text afterwards (readText)');
  let updates = 0;
  await readText(doc, () => { updates += 1; });
  const read = Math.round(performance.now() - started);
  assert.match(doc.text, /^Page 1\nChapter 1: the words on page 1\./, 'the text keeps its "Page N" marks for search and Ask Pip');
  assert.match(doc.text, /\nPage 300\nChapter 300: the words on page 300\.\n\n$/);
  assert.equal(doc.textPagesRead, undefined, 'once read, the book is no longer "reading"');
  assert.ok(updates >= 30, `the reader hears how far it got, about every 10 pages (${updates} updates)`);
  console.log(`# 300-page book: opened in ${opened} ms, all text read by ${read} ms`);
  await doc.pdf.destroy();
});

test('the text is read once, however often it is asked for', async () => {
  const doc = await documents.parseDocument(book(12));
  const first = readText(doc, () => {});
  assert.equal(readText(doc, () => {}), first, 'a second ask waits for the same reading');
  await first;
  assert.equal((doc.text.match(/\nPage \d+\n|^Page \d+\n/g) ?? []).length, 12);
  await doc.pdf.destroy();
});

test('while the text is read, search, Ask Pip and read aloud say so instead of "nothing found"', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('readText(active, '), 'the open book’s text is read in the background');
  assert.ok(app.includes('readingNote(active)'), 'search says it is still reading');
  for (const file of ['AskDocumentPanel.tsx', 'ReadAloudBar.tsx']) {
    const src = readFileSync(new URL(`../src/components/${file}`, import.meta.url), 'utf8');
    assert.ok(src.includes('readingNote(document)'), `${file} says the text is still being read`);
  }
});

// Review fix: turning the page while the text is read makes a new copy of the book (App's goToPage: { ...doc, lastPage }).
// The reading must carry on for the copy, not start again from page 1 next to the old one; on a phone each page turn
// added another full read of all 300 pages.
test('turning the page while the text is read does not start the reading again', async () => {
  const doc = await documents.parseDocument(book(300));
  const getPage = doc.pdf.getPage.bind(doc.pdf);
  let pagesRead = 0;
  doc.pdf.getPage = (n) => { pagesRead += 1; return getPage(n); };
  let copies = [doc];
  const reads = [];
  let turned = false;
  reads.push(readText(doc, () => {
    if (turned) return;
    turned = true; // the first progress update: the reader is on page 2, 3 and 4 in quick turns
    for (let p = 2; p <= 4; p += 1) {
      const copy = { ...copies.at(-1), lastPage: p };
      copies.push(copy);
      reads.push(readText(copy, () => {}));
    }
  }));
  await reads[0];
  await Promise.all(reads);
  const latest = copies.at(-1);
  assert.equal(pagesRead, 300, `each page's text is read once (${pagesRead} page reads)`);
  assert.match(latest.text, /\nPage 300\nChapter 300: the words on page 300\.\n\n$/, 'the book on screen gets the text');
  assert.equal(latest.textPagesRead, undefined, 'and is no longer "reading"');
  await doc.pdf.destroy();
});
