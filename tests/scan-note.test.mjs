// The owner, 1 Dec 2026: "some pdf or books cant see the text inside... must read all files inside". A scanned page is a
// picture with no text: it still shows, but search, read aloud and Ask Pip can't read it, and the reader is told so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scannedPages, scanNote } from '../src/lib/scan-note.ts';

const partly = 'Page 1\nChapter one begins here.\n\nPage 2\n  \n\nPage 3\nThe end.\n\nPage 4\n\n\n';

test('a page with 0 characters of text counts as scanned; a page with text does not', () => {
  assert.deepEqual(scannedPages(partly), [2, 4]);
  assert.deepEqual(scannedPages('Page 1\nAll text.\n\n'), []);
});

test('the page note is shown on a page with no text, and only on a PDF that is not a photo', () => {
  const viewer = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');
  assert.match(viewer, /!isPicture\(document\.file\) && !textOfPage\(document\.text, page\) && <Suspense fallback=\{null\}><ScanNote /);
  const note = readFileSync(new URL('../src/components/ScanNote.tsx', import.meta.url), 'utf8');
  assert.match(note, /className="scan-notice"/);
  assert.match(note, /This page is a scanned picture/);
});

test('search flags a partly scanned book and a fully scanned one', () => {
  assert.match(scanNote(partly), /2 of 4 pages are scanned pictures/);
  assert.match(scanNote('Page 1\n\n\nPage 2\n\n\n'), /This book is scanned/);
  assert.equal(scanNote('Page 1\nAll text.\n\n'), '');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /<ScanNote text=\{active\.text\} \/>/);
});
