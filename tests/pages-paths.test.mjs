// The site is served from a GitHub Pages subfolder (/ghost-pdf-reader/).
// Any path that starts with "/" points at the domain root there and 404s, leaving a blank page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('vite builds with relative asset paths', () => {
  assert.match(read('vite.config.ts'), /base:\s*['"]\.\/['"]/);
});

test('index.html links public files relatively', () => {
  const html = read('index.html');
  for (const match of html.matchAll(/<link[^>]+href="([^"]+)"/g)) {
    assert.ok(!match[1].startsWith('/'), `root-absolute link: ${match[1]}`);
  }
});

test('service worker is registered under the app base, not the domain root', () => {
  const main = read('src/main.tsx');
  assert.doesNotMatch(main, /register\(['"]\/sw\.js/);
  assert.match(main, /BASE_URL/);
});

test('service worker and manifest use relative paths', () => {
  assert.doesNotMatch(read('public/sw.js'), /['"]\/(manifest|ghost|icon)/);
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.ok(!manifest.start_url.startsWith('/') && !manifest.scope.startsWith('/'));
  for (const icon of manifest.icons) assert.ok(!icon.src.startsWith('/'), icon.src);
});

test('GitHub Pages publishes the built dist folder, not the raw source', () => {
  const workflow = read('.github/workflows/deploy-pages.yml');
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /path:\s*dist/);
});
