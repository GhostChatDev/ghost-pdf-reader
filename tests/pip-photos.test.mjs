import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/pip-design.css', import.meta.url), 'utf8');
const install = readFileSync(new URL('../src/components/InstallPrompt.tsx', import.meta.url), 'utf8');
const mascot = readFileSync(new URL('../src/components/Mascot.tsx', import.meta.url), 'utf8');

const rule = (selector) => {
  const at = css.indexOf(selector + '{');
  assert.ok(at >= 0, `missing CSS rule ${selector}`);
  return css.slice(at, css.indexOf('}', at));
};

test('install button is centred and no longer inherits the left-aligned coral pdf-button style', () => {
  assert.doesNotMatch(install, /pdf-button install-btn/);
  assert.match(install, /className="button install-btn"/);
  assert.match(rule('.install-btn'), /justify-content:center/);
  assert.match(rule('.install-btn'), /text-align:center/);
  assert.match(rule('.install-actions'), /justify-content:center/);
});

test('welcome screen (photo 4): wordmark, reading cat with book and flashlight, coral Get Started', () => {
  assert.match(app, /intro-mark">PIP<span>READER/);
  assert.match(app, /Welcome to PIPReader!/);
  assert.match(app, /className="get-started"/);
  assert.match(app, /<Mascot reading \/>/);
  assert.match(mascot, /mascot-flashlight/);
  assert.match(mascot, /mascot-book/);
  assert.match(rule('.get-started'), /coral|#E65C4F/i);
});

test('home (photo 1): Open PDF arrow, cat, headline, framed upload card with coral corners, citation note, Recent Reads', () => {
  assert.match(app, /'Open PDF'\}<ArrowRight/);
  assert.match(app, /home-cat"><Mascot \/>/);
  assert.match(app, /Ask your PDF anything\./);
  assert.match(app, /corner corner-tl/);
  assert.match(app, /corner corner-br/);
  assert.match(app, /Tap or Drag to Upload PDF\./);
  assert.match(app, /Every answer points to its source page so you can check it\./);
  assert.match(app, /className="recent-reads"/);
  assert.match(rule('.recent-reads,.reader-area .journey-card'), /#2D3130/);
});

test('reader bar (photo 2): dark charcoal with teal P. X badge and Ask Pip', () => {
  assert.match(rule('.reader-area .document-toolbar'), /background:#2D3130/);
  assert.match(app, /className="page-badge"[^>]*>P\. \{page\}/);
  assert.match(app, /'Ask Pip'/);
  assert.match(rule('.page-badge'), /tabular-nums/);
});

test('entrance motions exist and are switched off for reduced motion', () => {
  assert.match(css, /@keyframes pip-rise/);
  assert.match(css, /@keyframes pip-bob/);
  const reduced = css.slice(css.indexOf('@media(prefers-reduced-motion:reduce)'));
  assert.ok(reduced.length > 30, 'missing reduced-motion block');
  for (const sel of ['.intro-inner', '.document-toolbar', '.upload-card', '.home-cat .pip']) {
    assert.ok(reduced.slice(0, reduced.indexOf('}')).includes(sel), `${sel} not covered by reduced motion`);
  }
  assert.match(reduced, /animation:none!important/);
});

test('photo 2: reader bar has ‹ P. X › page arrows beside Ask Pip, 44px targets', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pip-design.css', import.meta.url), 'utf8');
  assert.match(app, /aria-label="Previous page \(reader bar\)"/);
  assert.match(app, /aria-label="Next page \(reader bar\)"/);
  assert.ok(app.indexOf('page-nav') < app.indexOf('ask-pip'), 'page arrows come before Ask Pip');
  assert.match(css, /\.page-nav-btn\{min-width:44px;min-height:44px/);
  assert.match(css, /document-toolbar\{background:#2D3130/);
});
