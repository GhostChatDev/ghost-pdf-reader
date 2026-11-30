import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jpegToPdf, imageExtensions } from '../src/lib/image-pdf.ts';
import { fileProblem } from '../src/lib/search.ts';

// HEIC (an iPhone's photos) opens where the browser can read it (Safari, the owner, 30 Nov 2026: "Input image"); where
// it can't (Chrome), imageFileToPdf says so plainly. TIFF still gets a clear message before anything is read.
test('PNG, JPG, WebP and HEIC photos are accepted; TIFF still gets a clear message', () => {
  assert.equal(fileProblem('ghost-media-demo.png', 1000), '');
  assert.equal(fileProblem('Photo.JPG', 1000), '');
  assert.equal(fileProblem('scan.webp', 1000), '');
  assert.equal(fileProblem('IMG_0042.HEIC', 1000), '');
  assert.equal(fileProblem('photo.heif', 1000), '');
  assert.ok(imageExtensions.includes('heic') && imageExtensions.includes('heif'), 'HEIC opens as a picture, not as text');
  assert.match(fileProblem('scan.tiff', 10), /isn’t supported/);
  for (const ext of imageExtensions) assert.equal(fileProblem(`a.${ext}`, 10), '');
});

test('jpegToPdf builds a one-page PDF whose xref offsets point at each object', () => {
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = jpegToPdf(fakeJpeg, 640, 480);
  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text, /\/MediaBox \[0 0 640 480\]/);
  assert.match(text, /\/Filter \/DCTDecode \/Length 4 /);
  const startxref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.ok(text.slice(startxref).startsWith('xref'));
  const offsets = [...text.slice(startxref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  assert.equal(offsets.length, 5);
  offsets.forEach((offset, i) => assert.ok(text.slice(offset).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
});
