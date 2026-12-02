// Blank books on phones (the owner, 1 Dec 2026: "its blank with 300 pages.. must read all files inside.. and optimize
// it"): the thumbnail strip drew every page of the book at once (300 small canvases for a 300-page book), on top of the
// page being read. Each thumbnail is now drawn only near the screen, like the pages of the continuous view (NearScreen),
// and let go when it is far away. tests/browser/lazy-thumbnails.mjs proves it in a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');

test('every thumbnail is drawn only near the screen (inside NearScreen)', () => {
  const thumbnails = [...source.matchAll(/<PdfThumbnail\b/g)];
  assert.ok(thumbnails.length >= 1, 'the viewer still shows thumbnails');
  for (const { index } of thumbnails) {
    const before = source.slice(0, index).trimEnd();
    assert.match(before, /<NearScreen\b[^<>]*>$/, `a thumbnail is drawn outside NearScreen: ${source.slice(index, index + 60)}`);
  }
});

test('the thumbnails watch the screen, not the continuous view\'s own scroll box', () => {
  const strip = source.slice(source.indexOf('function ThumbnailStrip'));
  assert.ok(strip.startsWith('function ThumbnailStrip'), 'one thumbnail strip serves every view');
  const near = strip.match(/<NearScreen\b[^<>]*>/)?.[0] ?? '';
  assert.doesNotMatch(near, /scroller=\{continuousRef\}/);
  // Thumbnails sit side by side; a waiting one keeps a thumbnail's room so the strip never jumps.
  assert.match(near, /\binline\b/);
});

// Review fixes: a waiting thumbnail is still its button (Tab reaches every page), sized like the drawn ones.
test('a thumbnail far from the screen keeps its button and a thumbnail-sized room', () => {
  const strip = source.slice(source.indexOf('function ThumbnailStrip'));
  const near = strip.match(/<NearScreen\b[^<>]*>/)?.[0] ?? '';
  assert.match(near, /\bkeep\b/, 'the strip keeps each thumbnail button while it is not drawn');
  assert.match(strip, /<PdfThumbnail\b[^>]*\bsize=\{size\}[^>]*onDrawn=/, 'a waiting thumbnail takes the size the drawn ones have');
  const thumb = source.slice(source.indexOf('function PdfThumbnail'));
  assert.match(thumb, /useContext\(Near\)/, 'a thumbnail draws only when NearScreen says it is near');
});
