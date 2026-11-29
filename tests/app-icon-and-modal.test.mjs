import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

test('installed app icon is the Pip mascot PNG, not the old icon.jpg', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  const srcs = manifest.icons.map((icon) => icon.src);
  assert.ok(srcs.includes('./icon-192.png') && srcs.includes('./icon-512.png'));
  assert.ok(!srcs.includes('./icon.jpg'));
  for (const file of ['public/icon-192.png', 'public/icon-512.png']) {
    const head = readFileSync(file).subarray(0, 8);
    assert.deepEqual([...head], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${file} is a PNG`);
  }
  assert.match(readFileSync('public/ghost.svg', 'utf8'), /Pip the cat/);
  assert.match(readFileSync('public/sw.js', 'utf8'), /icon-512\.png/);
  assert.ok(existsSync('public/icon-512.png'));
});

test('Open PDF dialog mascot never captures taps meant for the X button', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  assert.match(css, /\.import-dialog \.mascot,\.import-dialog \.pip\{pointer-events:none\}/);
  assert.match(css, /\.modal-close\{min-width:44px;min-height:44px\}/);
});
