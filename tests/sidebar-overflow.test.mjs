import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('sidebar file card constrains long unbroken filenames so cards never overflow the drawer', () => {
  const baseCss = readFileSync('src/base.css', 'utf8');
  const stylesCss = readFileSync('src/styles.css', 'utf8');

  assert.match(
    baseCss,
    /\.file-list\{[^}]*grid-template-columns:minmax\(0,1fr\)/,
    '.file-list grid must use minmax(0,1fr) so items cannot expand past the sidebar width',
  );
  assert.match(
    baseCss,
    /\.file-list li\{[^}]*min-width:0[^}]*overflow:hidden/,
    '.file-list li must constrain min-width:0 and overflow:hidden',
  );
  assert.match(
    baseCss,
    /\.file-open>span\{[^}]*min-width:0[^}]*overflow:hidden[^}]*text-overflow:ellipsis/,
    '.file-open>span must set min-width:0 and ellipsis overflow for long unbroken filenames',
  );
  assert.match(
    stylesCss,
    /\.library\.is-open\{[^}]*overflow-x:hidden/,
    'mobile library drawer must prevent horizontal overflow',
  );
});
