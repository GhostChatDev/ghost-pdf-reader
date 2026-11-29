// PipReader inside Ghost Chat (ghostchat.tech/reader): reading is free with no account; Ask AI needs a Ghost Chat account
// and is paid from its balance. PipReader never sees the Ghost Chat sign-in: it sends each question to the Ghost Chat
// page by message and gets back the answer or a plain error code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bridge = readFileSync('src/lib/ghostchat.ts', 'utf8');
const panel = readFileSync('src/components/AskDocumentPanel.tsx', 'utf8');

test('only Ghost Chat (and local tests) count as the host, and only its own answer to this question is read', () => {
  assert.match(bridge, /\^https:\\\/\\\/\(www\\\.\)\?ghostchat\\\.tech\$/);
  assert.match(bridge, /if \(event\.origin !== host \|\| event\.source !== window\.parent\) return;/);
  assert.match(bridge, /data\.id !== id/);
  assert.match(bridge, /window\.parent\.postMessage\(\{ type: 'pipreader:ask', id, question: question\.slice\(0, 4000\), chunks \}, host\)/, 'sent only to the Ghost Chat page');
  assert.doesNotMatch(bridge, /localStorage|privy|token/i, 'never touches Ghost Chat sign-ins');
  assert.match(bridge, /'timeout'/, 'never waits forever');
});

test('the panel asks through Ghost Chat when inside it, and says what to do for each Ghost Chat answer', () => {
  assert.match(panel, /if \(host\) return askThroughGhostChat\(host, prompt, excerpts, abort\.signal\);/);
  assert.match(panel, /Sign in to Ghost Chat/);
  assert.match(panel, /Open Ghost Chat Wallet/);
  assert.match(panel, /paid from your Ghost Chat balance/);
  assert.match(bridge, /code === 'sign_in'/);
  assert.match(bridge, /deposit_required/);
});

test('on its own (GitHub Pages, no AI server) it points to Ghost Chat instead of a server error', () => {
  assert.match(panel, /AI works inside Ghost Chat: open ghostchat\.tech\/reader/);
});
