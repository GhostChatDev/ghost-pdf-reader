import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Open PDF import modal X button stays stacked above Mascot SVG so clicking it closes the dialog', () => {
  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(appSource, /className="icon-button modal-close"\s+onClick=\{\(\)\s*=>\s*setPanel\(''\)\}\s+aria-label="Close import dialog"/);
  const stylesSource = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(stylesSource, /\.modal-close\{[^}]*z-index:2/);
});
