import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('manifest is valid PWA JSON with required fields', () => {
  const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.name, 'PipReader — Private document reader');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.start_url);
  assert.ok(manifest.theme_color);
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  assert.ok(manifest.icons.every((icon) => icon.src && icon.sizes && icon.type));
});

test('service worker caches app shell and uses network-first for navigation', () => {
  const sw = fs.readFileSync('public/sw.js', 'utf8');
  assert.ok(sw.includes('CACHE'), 'sw defines a cache name');
  assert.ok(sw.includes("fetch"), 'sw handles fetch events');
  assert.ok(sw.includes("navigate"), 'sw handles navigation requests');
});

// The owner, 29 Nov 2026: PipReader is Ghost Chat's product, no "bring your own key". The AI panel says what Pip's AI can
// do and how to use it, and never asks a reader to set up an API key (the developer guide was shown to everyone).
test('the AI panel says what Pip’s AI can do and how to use it, and never asks for an API key', () => {
  const panel = fs.readFileSync('src/components/AskDocumentPanel.tsx', 'utf8');
  assert.ok(panel.includes('What Pip’s AI can do'), 'what it can do');
  assert.ok(panel.includes('How to use it'), 'how to use it');
  for (const dev of ['installation guide', 'OPENROUTER_API_KEY', 'openrouter.ai', 'server configuration']) assert.ok(!panel.includes(dev), `no developer setup: ${dev}`);
});

test('PWA install instructions are in App privacy dialog', () => {
  const app = fs.readFileSync('src/App.tsx', 'utf8');
  assert.ok(app.includes('Install as an app (PWA)'), 'PWA section heading');
  assert.ok(app.includes('Add to Home Screen'), 'iOS instructions');
  assert.ok(!app.includes('operator setup') && !app.includes('OPENROUTER_API_KEY'), 'no operator setup shown to readers');
  assert.ok(app.includes('<h3>Ask AI</h3>'), 'what Ask AI is, in plain words');
});

test('index.html links manifest and registers service worker', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('manifest.webmanifest'), 'manifest link');
  const main = fs.readFileSync('src/main.tsx', 'utf8');
  assert.ok(main.includes('serviceWorker'), 'sw registration');
  assert.ok(html.includes('theme-color'), 'theme meta');
});

test('long file names wrap within sidebar cards', () => {
  const css = fs.readFileSync('src/styles.css', 'utf8');
  assert.match(css, /\.file-copy strong\{[^}]*overflow-wrap:anywhere/);
  assert.match(css, /\.file-copy strong\{[^}]*word-break:break-word/);
  assert.match(css, /\.file-item\{[^}]*max-width:100%/);
});

test('library search exposes empty and no-result states and accessible favorite filter', () => {
  const app = fs.readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /className="library-no-results" role="status"/);
  assert.match(app, /No documents match your search/);
  assert.match(app, /aria-label="Show favorite documents only"/);
  assert.match(app, /aria-pressed=\{favoritesOnly\}/);
});

test('Markdown is accepted and read as local text', () => {
  const search = fs.readFileSync('src/lib/search.ts', 'utf8');
  const documents = fs.readFileSync('src/lib/documents.ts', 'utf8');
  assert.match(search, /'md', 'markdown'/);
  assert.match(documents, /extension === 'md' \|\| extension === 'markdown'/);
  assert.match(search, /Choose PDF, TXT, MD, DOCX, CSV or XLSX/);
});

test('service worker only caches safe same-origin GET responses', () => {
  const sw = fs.readFileSync('public/sw.js', 'utf8');
  assert.ok(sw.includes("request.method !== 'GET'"), 'does not cache mutations');
  assert.ok(sw.includes("response.ok && response.type === 'basic'"), 'does not cache errors or cross-origin responses');
});
