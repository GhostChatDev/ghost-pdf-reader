// PipReader's own home (reader.ghostchat.tech on Vercel, 29 Nov 2026): the repository goes private, and GitHub Pages
// stops serving private repositories on the free plan. Vercel builds the same site from it. Only Ghost Chat may show
// PipReader in a frame (another site framing it could pass itself off as PipReader); opened on its own it works anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

test('Vercel builds the site the same way as before: npm run build, served from dist', () => {
  assert.equal(config.buildCommand, 'npm run build');
  assert.equal(config.outputDirectory, 'dist');
});

test('only Ghost Chat can show PipReader in a frame', () => {
  const all = (config.headers ?? []).filter((h) => h.source === '/(.*)').flatMap((h) => h.headers);
  const csp = all.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  assert.match(csp, /frame-ancestors 'self' https:\/\/ghostchat\.tech https:\/\/www\.ghostchat\.tech/);
  assert.doesNotMatch(csp, /frame-ancestors[^;]*\*/, 'never any site');
  assert.equal(all.find((h) => h.key === 'X-Content-Type-Options')?.value, 'nosniff');
});
