// Squeezed text (the owner, 1 Dec 2026: "bug text"). The "Delete Layer 2 and everything drawn on it?" box sat in the
// layer row's 40 px eye column, one word per line; and the Save notes dialog's "0 / 20,000 characters" ran into
// "One download per press" with no space, because .export-meta had no style at all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = ['styles.css', 'base.css', 'reader-tools.css', 'theme.css'].map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).join('\n');
const rule = (selector) => { const m = css.match(new RegExp(`(?:^|[}\\n])${selector.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')}\\{([^}]*)\\}`)); return m ? m[1] : ''; };

test('the Delete Layer box takes the whole layer row, not the 40 px eye column', () => {
  assert.match(rule('.drawing-layers li>.layer-note'), /grid-column:1\/-1/);
});

test('the Save notes character count and "One download per press" are styled apart', () => {
  const meta = rule('.export-meta');
  assert.ok(meta, '.export-meta has a style');
  assert.match(meta, /display:flex/);
  assert.match(meta, /justify-content:space-between/);
  assert.match(meta, /flex-wrap:wrap/);
  assert.match(meta, /gap:/);
});
