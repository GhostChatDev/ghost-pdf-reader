// Ask Pip never spends paid credit: once Ghost Chat says the free messages are used up, PipReader sends no more
// questions that day (it shows the "Get Ghost Chat for more" link instead). The block is a day marker, not a counter;
// Ghost Chat stays the only place that knows the real number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const panel = readFileSync('src/components/AskDocumentPanel.tsx', 'utf8');

test('the day marker blocks only on the day it was set', async () => {
  const { dayKey, freeUsedUpToday } = await import('../src/lib/ghostchat.ts');
  const monday = new Date('2026-12-07T10:00:00');
  const tuesday = new Date('2026-12-08T10:00:00');
  assert.equal(dayKey(monday), '2026-12-07');
  assert.equal(freeUsedUpToday(dayKey(monday), monday), true);
  assert.equal(freeUsedUpToday(dayKey(monday), tuesday), false, 'a new day lets the next question go to Ghost Chat again');
  assert.equal(freeUsedUpToday(null, monday), false);
  assert.equal(freeUsedUpToday(42, monday), false);
});

test('the panel stops before sending a question when the free messages are used up', () => {
  const start = panel.indexOf('async function ask(');
  const guard = panel.indexOf('freeUsedUpToday(', start);
  const send = panel.indexOf('askThroughGhostChat(', start);
  assert.ok(start > 0 && guard > start, 'ask() checks the marker');
  assert.ok(guard < send, 'the check comes before anything is sent to Ghost Chat');
  assert.match(panel, /sessionSet\(usedUpKey, dayKey\(\)\)/, 'the marker is set when Ghost Chat reports none left');
  assert.match(panel, /shouldOfferGhostChat\(meta\)/);
  assert.match(panel, /code === 'free_limit'|reason\.code === 'free_limit'/, 'and when Ghost Chat refuses with free_limit');
});
