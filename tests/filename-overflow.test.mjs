import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

test('long library file names wrap instead of overflowing the sidebar', () => {
  const rule = css.match(/\.file-open>span\{([^}]*)\}/);
  assert.ok(rule, '.file-open>span rule exists');
  assert.match(rule[1], /overflow-wrap:anywhere/);
  assert.match(rule[1], /white-space:normal/);
});

test('old sepia/dark class themes are gone (theme lives on html[data-theme])', () => {
  assert.doesNotMatch(css, /\.theme-sepia\{|\.theme-dark/);
});
