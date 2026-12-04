// Ask Pip when the free daily messages run out: a plain "Get Ghost Chat for more" link to ghostchat.tech instead of an
// error. The count comes only from Ghost Chat's own answer (freeLeft); PipReader keeps no counter of its own and holds
// no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bridge = readFileSync('src/lib/ghostchat.ts', 'utf8');
const panel = readFileSync('src/components/AskDocumentPanel.tsx', 'utf8');

test('used-up free messages give a "Get Ghost Chat for more" link to ghostchat.tech, not an error', async () => {
  const { ghostChatMessage, GET_GHOST_CHAT } = await import('../src/lib/ghostchat.ts');
  assert.equal(GET_GHOST_CHAT.label, 'Get Ghost Chat for more');
  assert.equal(GET_GHOST_CHAT.href, 'https://ghostchat.tech');
  const used = ghostChatMessage('free_limit');
  assert.deepEqual(used.link, GET_GHOST_CHAT);
  assert.doesNotMatch(used.text, /error|failed/i);
  assert.equal(ghostChatMessage('sign_in').link, undefined, 'only the used-up case gets the link');
  assert.equal(ghostChatMessage('rate_limited').link, undefined);
});

test('when Ghost Chat reports 0 free messages left, the link shows next to the answer', async () => {
  const { shouldOfferGhostChat } = await import('../src/lib/ghostchat.ts');
  assert.equal(shouldOfferGhostChat({ billing: 'free', freeLeft: 0 }), true);
  assert.equal(shouldOfferGhostChat({ billing: 'free', freeLeft: 6 }), false);
  assert.equal(shouldOfferGhostChat({ billing: 'free' }), false, 'no number from Ghost Chat: no guess');
  assert.equal(shouldOfferGhostChat({ billing: 'paid' }), false);
  assert.equal(shouldOfferGhostChat(null), false);
});

test('the panel shows the link as a real anchor, and PipReader keeps no counter or key of its own', () => {
  assert.match(panel, /GET_GHOST_CHAT\.href/);
  assert.match(panel, /rel="noopener noreferrer"/);
  assert.match(panel, /shouldOfferGhostChat\(meta\)/);
  assert.doesNotMatch(bridge + panel, /freeLeft\s*[-+]=|freeLeft--|localStorage\.\w+\(['"`][^'"`]*free/i, 'no local free-message counter');
  assert.doesNotMatch(bridge + panel, /\bsk-[A-Za-z0-9]{8,}|api[_-]?key\s*[:=]/i, 'no key in the app');
});
