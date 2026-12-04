import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const DAY = 24 * 60 * 60 * 1000;

function memoryStore() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

test('Pro features are listed in one config file, and reading is not one of them', async () => {
  const { PRO_FEATURES, isProFeature } = await import('../src/lib/pro-config.ts');
  assert.ok(PRO_FEATURES.length >= 2);
  for (const f of PRO_FEATURES) assert.ok(f.id && f.label);
  assert.equal(isProFeature('ask-pip'), true);
  assert.equal(isProFeature('save-notes'), true);
  for (const free of ['read-pdf', 'read-picture', 'read-markdown']) assert.equal(isProFeature(free), false);
});

test('the trial starts on first use, is saved on this device, and unlocks every Pro feature for 7 days', async () => {
  const { trialStart, trialActive, canUse, TRIAL_DAYS } = await import('../src/lib/trial.ts');
  assert.equal(TRIAL_DAYS, 7);
  const store = memoryStore();
  const t0 = Date.UTC(2026, 0, 1);
  assert.equal(trialStart(store, t0), t0);
  assert.equal(trialStart(store, t0 + 3 * DAY), t0, 'the first start is kept, not reset');
  assert.equal(trialActive(store, t0 + 7 * DAY - 1), true);
  assert.equal(canUse('ask-pip', store, t0 + 6 * DAY), true);
  assert.equal(canUse('save-notes', store, t0 + 6 * DAY), true);
});

test('after 7 days Pro features are locked and reading stays free', async () => {
  const { trialStart, trialActive, canUse } = await import('../src/lib/trial.ts');
  const store = memoryStore();
  const t0 = Date.UTC(2026, 0, 1);
  trialStart(store, t0);
  const later = t0 + 7 * DAY + 1;
  assert.equal(trialActive(store, later), false);
  assert.equal(canUse('ask-pip', store, later), false);
  assert.equal(canUse('save-notes', store, later), false);
  assert.equal(canUse('read-pdf', store, later), true);
  assert.equal(canUse('read-markdown', store, later), true);
});

test('the Unlock Pro sheet only explains: $4.99 once, no payment, no buy button', () => {
  const sheet = read('src/components/ProSheet.tsx');
  assert.match(sheet, /Unlock Pro, \$4\.99 once/);
  assert.match(sheet, /role="dialog"/);
  assert.doesNotMatch(sheet, /stripe|checkout|fetch\(|Buy now|<form/i);
});

test('Ask Pip and Save notes show a Pro mark and open the sheet when locked', () => {
  const app = read('src/App.tsx');
  assert.match(app, /import ProSheet from '\.\/components\/ProSheet'/);
  assert.match(app, /canUse\('ask-pip'/);
  assert.match(app, /canUse\('save-notes'/);
  assert.match(app, /className="pro-mark"/);
});
