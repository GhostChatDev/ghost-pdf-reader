import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampFitZoom } from '../src/lib/pdf-layout.ts';

test('fit to width lets a 612pt page fit a phone-width reader', () => {
  const available = 358; // 390px phone minus padding
  const zoom = clampFitZoom(available / 612);
  assert.ok(zoom < 0.6, `zoom ${zoom} should go below 60%`);
  assert.ok(612 * zoom <= available, 'rendered page must not be wider than the reader');
});

test('fit zoom stays within sane bounds', () => {
  assert.equal(clampFitZoom(5), 2);
  assert.equal(clampFitZoom(0.01), 0.25);
  assert.equal(clampFitZoom(NaN), 1);
});
