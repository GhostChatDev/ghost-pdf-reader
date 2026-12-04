// Design structure (DESIGN.md): one spacing scale, one type scale, one radius set, every state styled
// in light and dark, one primary button per screen. Reads the polish layer, which is imported last.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = read('src/polish.css');
const app = read('src/App.tsx');
const main = read('src/main.tsx');

const SPACE = ['4px', '8px', '16px', '24px', '32px'];
const TYPE = ['12px', '14px', '16px', '20px', '28px', '40px'];

test('the scales are defined once on :root from DESIGN.md', () => {
  const root = css.match(/:root\{([^}]*)\}/)?.[1] ?? '';
  ['xs', 'sm', 'md', 'lg', 'xl'].forEach((k, i) => assert.match(root, new RegExp(`--sp-${k}:${SPACE[i]}`)));
  ['caption', 'label', 'body', 'title', 'heading', 'display'].forEach((k, i) => assert.match(root, new RegExp(`--fs-${k}:${TYPE[i]}`)));
  for (const [k, v] of [['sm', '10px'], ['md', '16px'], ['lg', '22px']]) assert.match(root, new RegExp(`--r-${k}:${v}`));
});

test('every spacing and font size in the polish layer comes from the scales', () => {
  const body = css.replace(/:root\{[^}]*\}/, '');
  for (const m of body.matchAll(/(padding|margin|gap|font-size|border-radius)(?:-[a-z]+)?:([^;}]+)/g)) {
    const raw = m[2].replace(/!important/, '').trim();
    for (const part of raw.split(/\s+/)) {
      assert.ok(part === '0' || part === 'auto' || part.startsWith('var(--'), `${m[0]} uses ${part}, not a token`);
    }
  }
});

test('the polish layer is loaded after every other stylesheet', () => {
  assert.match(main, /import '\.\/polish\.css';/);
  assert.ok(main.indexOf("'./polish.css'") > main.indexOf("'./App'"), 'polish.css must come after App so it wins');
});

test('empty, loading, error, offline and long-name states are styled in light and dark', () => {
  for (const sel of ['.library-empty', '.reader-status', '.error-banner', '.offline-notice', '[aria-busy="true"]']) {
    assert.ok(css.includes(sel), `missing ${sel}`);
    assert.ok(css.includes(`html[data-theme="dark"] ${sel}`), `missing dark ${sel}`);
  }
  const ruleOf = (sel) => css.match(new RegExp(`(?:^|[}\\n])${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`))?.[1] ?? '';
  assert.match(ruleOf('.reader-name'), /text-overflow:ellipsis/, 'a long open-file name ends in an ellipsis');
  assert.match(ruleOf('.file-open>span'), /-webkit-line-clamp:2/, 'a long library name stops at two lines');
});

test('one primary button per screen', () => {
  const [home, rest] = app.split("{panel === 'import'");
  assert.equal((home.match(/button aqua/g) ?? []).length, 1, 'home screen: only Open PDF is primary');
  assert.doesNotMatch(read('src/components/ContinueReading.tsx'), /button aqua/, 'Continue Reading is not a second primary');
  const importDialog = rest.split("{panel === 'privacy'")[0];
  assert.equal((importDialog.match(/button aqua/g) ?? []).length, 1, 'import dialog: only Choose files is primary');
});

test('an offline notice is shown from the browser connection state', () => {
  assert.match(app, /<OfflineNotice \/>/);
  const notice = read('src/components/OfflineNotice.tsx');
  assert.match(notice, /navigator\.onLine/);
  assert.match(notice, /addEventListener\('offline'/);
  assert.match(notice, /role="status"/);
});
