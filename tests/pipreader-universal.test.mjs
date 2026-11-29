import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const baseCss = await readFile(new URL('../src/base.css', import.meta.url), 'utf8');
const stylesCss = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const searchTs = await readFile(new URL('../src/lib/search.ts', import.meta.url), 'utf8');
const documentsTs = await readFile(new URL('../src/lib/documents.ts', import.meta.url), 'utf8');
const appTsx = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));

// --- Sidebar file card overflow guards (CSS classes: .file-item, .file-copy, .file-name) ---
test('sidebar file card (.file-item) constrains long unbroken filenames', () => {
  // file-item has max-width:100%, file-copy has min-width:0, file-name has overflow-wrap
  assert.ok(baseCss.includes('.file-item') && baseCss.includes('max-width:100%'), '.file-item must have max-width:100%');
  assert.ok(baseCss.includes('.file-copy') && baseCss.includes('min-width:0'), '.file-copy must have min-width:0');
});

test('file-name wraps long unbroken names', () => {
  // Check for overflow-wrap or word-break on file-name or file-copy strong
  const hasWrap = baseCss.includes('overflow-wrap:anywhere') || baseCss.includes('word-break:break-word');
  assert.ok(hasWrap, 'must have overflow-wrap:anywhere or word-break:break-word');
});

// --- Mobile install banner ---
test('mobile install banner wraps on small screens', () => {
  const mobileBlock = baseCss.slice(baseCss.indexOf('@media(max-width:600px)'));
  assert.ok(mobileBlock.includes('flex-wrap:wrap'), 'mobile install-banner must wrap');
});

// --- PipReader naming ---
test('app is named PipReader in index.html', () => {
  assert.ok(indexHtml.includes('PipReader'), 'index.html must contain PipReader');
});

test('manifest is named PipReader', () => {
  assert.ok(manifest.name.includes('PipReader'), 'manifest name must contain PipReader');
  assert.ok(manifest.short_name === 'PipReader', 'short_name must be PipReader');
});

// --- MD & file support ---
test('extensions includes md and markdown', () => {
  assert.ok(searchTs.includes("'md', 'markdown'"), 'extensions must include md and markdown adjacent');
});

test('fileProblem rejects unsupported types with clear message', () => {
  assert.ok(searchTs.includes('isn’t supported'), 'must have unsupported message');
  assert.ok(searchTs.includes('Choose PDF, TXT, MD, DOCX, CSV or XLSX'), 'message must list supported types including MD');
});

test('documents.ts routes MD files to text parsing', () => {
  assert.ok(documentsTs.includes("extension === 'md' || extension === 'markdown'"), 'must check for md/markdown extension');
});

test('accept attribute includes md extension', () => {
  assert.ok(documentsTs.includes('.md'), 'accept must include .md');
});

// --- styles.css overflow guard ---
test('styles.css prevents horizontal overflow', () => {
  assert.ok(stylesCss.includes('overflow-x:hidden') || stylesCss.includes('overflow-x: hidden'), 'styles.css must prevent horizontal overflow');
});
