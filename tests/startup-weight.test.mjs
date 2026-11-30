// Optimizing for 4 GB phones (the owner, 30 Nov 2026: "optimize pipreader"): the PDF engine (pdf.js, about 400 kB of
// script) loads with the first PDF, not with the app, so the home screen, pictures and text files start faster.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir) => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(name) ? [p] : []; });

test('no file loads the PDF engine at startup: only type imports, and documents.ts loads it on demand', () => {
  for (const file of files('src')) {
    const src = readFileSync(file, 'utf8');
    const loads = [...src.matchAll(/^import\s+(?!type\b)[^;]*from\s+'pdfjs-dist'/gm)];
    assert.equal(loads.length, 0, `${file} loads pdfjs-dist at startup`);
  }
  const documents = readFileSync('src/lib/documents.ts', 'utf8');
  assert.match(documents, /import\('pdfjs-dist'\)/, 'documents.ts loads the engine when a PDF opens');
});
