// Read-aloud speeds (src/lib/speech.ts). The owner, 1 Dec 2026: "Add the 0.5 and 0.25". The speed menu lists RATES,
// and a speed saved on this device is used again next time only when it is one of RATES (savedRateFrom).
import test from 'node:test';
import assert from 'node:assert/strict';
import { RATES, savedRateFrom } from '../src/lib/speech.ts';

test('the speed menu has 0.25x and 0.5x, slowest first, and still has the normal and fast speeds', () => {
  assert.ok(RATES.includes(0.25), `RATES is ${RATES.join(', ')}`);
  assert.ok(RATES.includes(0.5), `RATES is ${RATES.join(', ')}`);
  for (const r of [0.75, 1, 1.25, 1.5, 2]) assert.ok(RATES.includes(r), `${r} is still there`);
  assert.deepEqual([...RATES], [...RATES].sort((a, b) => a - b));
});

test('a saved 0.25x or 0.5x is kept the next time read aloud opens; anything else falls back to 1x', () => {
  assert.equal(savedRateFrom('0.25'), 0.25);
  assert.equal(savedRateFrom('0.5'), 0.5);
  assert.equal(savedRateFrom('1.5'), 1.5);
  assert.equal(savedRateFrom(null), 1);
  assert.equal(savedRateFrom('0.1'), 1);
  assert.equal(savedRateFrom('fast'), 1);
});
