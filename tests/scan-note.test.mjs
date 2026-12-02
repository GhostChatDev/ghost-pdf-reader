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
  assert.match(note, /No readable text on this page/);
});

test('search flags a partly scanned book and a fully scanned one', () => {
  assert.match(scanNote(partly), /2 of 4 pages have no readable text/);
  assert.match(scanNote('Page 1\n\n\nPage 2\n\n\n'), /This book has no readable text/);
  assert.equal(scanNote('Page 1\nAll text.\n\n'), '');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /<ScanNote text=\{active\.text\} \/>/);
});

// Review: books often have truly blank pages (the back of a title page). A page with no text is not always a scan, so
// the notes must not tell the reader a blank page "is a scanned picture" or that a book with 3 blank pages is part-scanned.
test('a page with no text is called blank or scanned, never certainly a scan', () => {
  const note = readFileSync(new URL('../src/components/ScanNote.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(note, /This page is a scanned picture/);
  assert.match(note, /blank or a scanned picture/);
  assert.match(scanNote(partly), /^2 of 4 pages have no readable text \(blank or scanned pictures\)/);
  assert.match(scanNote('Page 1\n\n\nPage 2\n\n\n'), /^This book has no readable text \(it’s probably scanned pictures\)/);
});

// Review: the page note was drawn over the bottom of the page, hiding the scan's last lines. It goes under the page.
test('the page note sits under the page, not over the scanned picture', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.pdf-page-wrap>\.scan-notice\{position:static;transform:none;/);
});
