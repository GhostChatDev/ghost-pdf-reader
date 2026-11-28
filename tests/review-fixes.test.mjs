import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importEach, scaledPoint, textLayerStyle } from '../src/lib/pdf-layout.ts';

test('text layer scales from the top-left, so a word at zoom 2 sits on the canvas word', () => {
  const style = textLayerStyle(1200, 1600, 2);
  assert.equal(style.transformOrigin, '0 0');
  assert.equal(style.width, 600);
  // A word laid out at (100, 50) must land at (200, 100) on a 2x canvas.
  assert.deepEqual(scaledPoint(100, 50, 2), { x: 200, y: 100 });
  // With the default centre origin it would land elsewhere: the old bug.
  assert.notDeepEqual(scaledPoint(100, 50, 2, [300, 400]), { x: 200, y: 100 });
});

test('one bad file does not stop the good files from opening', async () => {
  const files = ['a.pdf', 'broken.pdf', 'c.txt'].map((name) => ({ name }));
  const { imported, errors } = await importEach(files, async (file) => {
    if (file.name === 'broken.pdf') throw new Error('This PDF is damaged.');
    return file.name;
  });
  assert.deepEqual(imported, ['a.pdf', 'c.txt']);
  assert.deepEqual(errors, ['broken.pdf: This PDF is damaged.']);
});

test('the PDF canvas stays mounted while an error shows, so the next page can clear it', () => {
  const source = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');
  assert.ok(!/error \? <div[^]*?: <div className="pdf-page"/.test(source), 'canvas must not be swapped out for the error');
  assert.match(source, /\{error && <div className="reader-status" role="alert">/);
});
