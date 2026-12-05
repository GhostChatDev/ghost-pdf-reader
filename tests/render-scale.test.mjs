// Sharp pages at every zoom (the owner, 1 Dec 2026: "when zoom out its blur.. dont blur it..make it clear"). A page was
// drawn with one bitmap pixel per CSS pixel, so an iPad (2 screen pixels per CSS pixel) and a phone (3) stretched it.
// Now it's drawn at zoom x devicePixelRatio: at most 2x on a 4 GB phone, and never over iOS Safari's 16.7-million-pixel
// canvas limit (a bigger canvas draws blank).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_CANVAS_PIXELS, pageBitmap } from '../src/lib/render-scale.ts';

// A letter page (612 x 792 points) at 43%, as in the owner's iPad screenshot.
const page = { width: 612 * 0.43, height: 792 * 0.43 };

test('the bitmap has as many pixels as the screen shows: iPad (2) and phone (3)', () => {
  const ipad = pageBitmap({ ...page, dpr: 2 });
  assert.equal(ipad.ratio, 2);
  assert.deepEqual([ipad.width, ipad.height], [Math.ceil(page.width * 2), Math.ceil(page.height * 2)]);
  const phone = pageBitmap({ ...page, dpr: 3, memoryGb: 8 });
  assert.equal(phone.ratio, 3);
  assert.deepEqual([phone.width, phone.height], [Math.ceil(page.width * 3), Math.ceil(page.height * 3)]);
  assert.equal(pageBitmap({ ...page, dpr: 1 }).ratio, 1, 'a plain screen stays as it was');
});

test('a 4 GB phone draws at most 2x, to save memory', () => {
  assert.equal(pageBitmap({ ...page, dpr: 3, memoryGb: 4 }).ratio, 2);
  assert.equal(pageBitmap({ ...page, dpr: 3, memoryGb: 2 }).ratio, 2);
  assert.equal(pageBitmap({ ...page, dpr: 2, memoryGb: 4 }).ratio, 2, 'an iPad-like screen at 2x is untouched');
});

test('a huge page stays under 16.7 million pixels, so it never draws blank', () => {
  // An A0 poster (2384 x 3370 points) at 200% on an iPad: 9536 x 13480 = 128 million pixels unchecked.
  const poster = pageBitmap({ width: 2384 * 2, height: 3370 * 2, dpr: 2 });
  assert.ok(poster.width * poster.height <= MAX_CANVAS_PIXELS, `${poster.width} x ${poster.height}`);
  assert.ok(poster.width * poster.height > MAX_CANVAS_PIXELS * 0.95, 'and as sharp as the limit allows');
  assert.equal(MAX_CANVAS_PIXELS, 16_777_216);
});

test('odd values never break the page: no dpr, zero size', () => {
  assert.equal(pageBitmap({ ...page, dpr: Number.NaN }).ratio, 1);
  assert.equal(pageBitmap({ ...page, dpr: 0 }).ratio, 1);
  assert.deepEqual(pageBitmap({ width: 0, height: 0, dpr: 2 }), { ratio: 2, width: 0, height: 0 });
});

test('the page view draws at that size and shows it at the page size on screen', () => {
  const source = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');
  assert.match(source, /import\('\.\.\/lib\/render-scale'\)/, 'the helper loads with the first page, not with the app');
  assert.doesNotMatch(source, /from '\.\.\/lib\/render-scale'/, 'never in the first-load script');
  assert.match(source, /drawPage\(pdfPage, canvasRef\.current, zoom, rotation\)/);
  assert.doesNotMatch(source, /canvas\.width = Math\.ceil\(viewport\.width\);\n\s*canvas\.height = Math\.ceil\(viewport\.height\);\n\s*const context/, 'the old one-pixel-per-CSS-pixel drawing is gone');
  const helper = readFileSync(new URL('../src/lib/render-scale.ts', import.meta.url), 'utf8');
  assert.match(helper, /canvas\.width = bitmap\.width/);
  assert.match(helper, /canvas\.style\.width = `\$\{viewport\.width\}px`/, 'shown at the page size on screen');
});

// Review (2 Dec 2026): a sharp page holds 4x (iPad) to 9x (iPhone) the pixels it did. iOS Safari keeps a removed
// canvas's pixels until memory is cleaned up and draws new pages blank past its total canvas limit, so a page that
// leaves the screen (continuous view, a 300-page book) lets go of its pixels at once, not on the next zoom.
test('a page that leaves the screen lets go of its pixels at once', () => {
  const source = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');
  const page = source.slice(source.indexOf('function PdfPage('), source.indexOf('function NearScreen('));
  assert.match(page, /useEffect\(\(\) => \{\s*const canvas = canvasRef\.current;\s*return \(\) => \{ if \(canvas\) \{ canvas\.width = 0; canvas\.height = 0; \} \};\s*\}, \[\]\);/,
    'on leaving, the canvas is emptied (kept from when it was put on screen: React clears the ref first)');
});
