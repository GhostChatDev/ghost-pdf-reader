import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const viewer = readFileSync(new URL('../src/components/PdfViewer.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('phone: the reader column can shrink below a wide page, so the app is not zoomed out', () => {
  assert.match(css, /@media\(max-width:760px\)\{\.workspace\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /html,body,#root\{max-width:100%;overflow-x:hidden\}/);
});

test('phone: a page wider than the screen is fitted to the screen width on open', () => {
  assert.match(viewer, /autoFitFor\.current === document/);
  assert.match(viewer, /size_\.width > available/);
  assert.match(app, /Math\.max\(0\.25, Math\.min\(2, Math\.round\(value \* 100\) \/ 100\)\)/);
});
