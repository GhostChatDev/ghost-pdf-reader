// In every tab, with or without the day marker: an answer Ghost Chat marks as paid is turned down (free_limit, which
// shows "Get Ghost Chat for more"), never shown as a normal answer. A free answer still comes through.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const host = 'https://ghostchat.tech';
function fakeWindow() {
  const listeners = new Set();
  const sent = [];
  const parent = { postMessage: (data) => sent.push(data) };
  globalThis.window = {
    parent,
    addEventListener: (_t, fn) => listeners.add(fn),
    removeEventListener: (_t, fn) => listeners.delete(fn),
  };
  const reply = (data) => { for (const fn of [...listeners]) fn({ origin: host, source: parent, data }); };
  return { sent, reply };
}

// Not a free-only check: the request itself carries no free-only flag yet (Ghost Chat decides billing).
test('a free answer still comes through after the paid-answer guard', async () => {
  const { askThroughGhostChat } = await import('../src/lib/ghostchat.ts');
  const { sent, reply } = fakeWindow();
  const answer = askThroughGhostChat(host, 'What is on page 2?', [], new AbortController().signal);
  assert.equal(sent[0].type, 'pipreader:ask');
  reply({ type: 'pipreader:answer', id: sent[0].id, ok: true, answer: 'Page 2 says hi.', billing: 'free', freeLeft: 3 });
  assert.equal(await answer, 'Page 2 says hi.');
});

test('an answer billed as paid is refused as free_limit', async () => {
  const { askThroughGhostChat } = await import('../src/lib/ghostchat.ts');
  const { sent, reply } = fakeWindow();
  const answer = askThroughGhostChat(host, 'Summarise', [], new AbortController().signal);
  reply({ type: 'pipreader:answer', id: sent[0].id, ok: true, answer: 'A paid summary', billing: 'paid' });
  await assert.rejects(answer, (error) => error.code === 'free_limit');
});
