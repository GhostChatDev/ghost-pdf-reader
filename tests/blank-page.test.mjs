import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('a render crash shows a recovery screen instead of a blank page', () => {
  const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
  assert.match(main, /<ErrorBoundary><App \/><\/ErrorBoundary>/);
  const boundary = readFileSync(new URL('../src/components/ErrorBoundary.tsx', import.meta.url), 'utf8');
  assert.match(boundary, /getDerivedStateFromError/);
  assert.match(boundary, /Reload PipReader/);
});

test('the page says so when JavaScript is off', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<noscript>/);
});
