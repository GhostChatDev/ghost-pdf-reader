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
  assert.match(bridge, /window\.parent\.postMessage\(\{ type: 'pipreader:ask', id, task, question: question\.slice\(0, 4000\), chunks, \.\.\.\(doc \? \{ doc \} : \{\}\) \}, host\)/, 'sent only to the Ghost Chat page, with the task (Ghost Chat decides free or paid)');
  assert.doesNotMatch(bridge, /localStorage|privy|token/i, 'never touches Ghost Chat sign-ins');
  assert.match(bridge, /'timeout'/, 'never waits forever');
});

test('the panel asks through Ghost Chat when inside it, and says what to do for each Ghost Chat answer', () => {
  assert.match(panel, /if \(host\) return askThroughGhostChat\(host, prompt, excerpts, abort\.signal, task, setMeta, doc\);/);
  assert.match(panel, /Sign in to Ghost Chat/);
  assert.match(panel, /Open Ghost Chat Wallet/);
  assert.match(panel, /paid from your Ghost Chat balance/);
  assert.match(bridge, /code === 'sign_in'/);
  assert.match(bridge, /deposit_required/);
});

test('on its own (GitHub Pages, no AI server) it points to Ghost Chat instead of a server error', () => {
  assert.match(panel, /AI works inside Ghost Chat: open ghostchat\.tech\/reader/);
});

// Review, 29 Nov 2026: Cancel (or closing the panel) only stopped PipReader waiting; Ghost Chat's request went on and
// was charged. Now PipReader tells the Ghost Chat page to stop that question, and Ghost Chat refunds a stopped request.
test('Cancel tells Ghost Chat to stop that question; an answered question is never cancelled', async () => {
  const host = 'https://ghostchat.tech';
  const posted = [];
  const listeners = new Set();
  const parent = { postMessage: (message, origin) => posted.push({ message, origin }) };
  globalThis.window = { parent, addEventListener: (_type, listener) => listeners.add(listener), removeEventListener: (_type, listener) => listeners.delete(listener) };
  try {
    const { askThroughGhostChat } = await import('../src/lib/ghostchat.ts');
    const first = new AbortController();
    const asked = askThroughGhostChat(host, 'When is the deadline?', [{ page: 7, text: 'Applications close on 3 March.' }], first.signal);
    const { id } = posted[0].message;
    first.abort();
    await assert.rejects(asked, { name: 'AbortError' });
    assert.deepEqual(posted[1], { message: { type: 'pipreader:cancel', id }, origin: host }, 'that question, sent only to the Ghost Chat page');

    const second = new AbortController();
    const answered = askThroughGhostChat(host, 'Who signs?', [{ page: 2, text: 'The dean signs.' }], second.signal);
    const next = posted[2].message.id;
    for (const listener of [...listeners]) listener({ origin: host, source: parent, data: { type: 'pipreader:answer', id: next, ok: true, answer: 'The dean (page 2).' } });
    assert.equal(await answered, 'The dean (page 2).');
    second.abort();
    assert.equal(posted.length, 3, 'nothing to stop once answered');
  } finally {
    delete globalThis.window;
  }
});

// The owner, 29 Nov 2026: 10 free light questions a day; heavy tasks use the balance, or a short free preview without it.
test('the free count and a free preview come back with the answer; used-up free questions say what to do', async () => {
  const host = 'https://ghostchat.tech';
  const posted = [];
  const listeners = new Set();
  globalThis.window = { parent: { postMessage: (message) => posted.push(message) }, addEventListener: (_t, l) => listeners.add(l), removeEventListener: (_t, l) => listeners.delete(l) };
  try {
    const { askThroughGhostChat, ghostChatMessage } = await import('../src/lib/ghostchat.ts');
    let meta = null;
    const asked = askThroughGhostChat(host, 'Make flashcards', [{ page: 1, text: 'Cells divide by mitosis.' }], new AbortController().signal, 'flashcards', (m) => { meta = m; });
    const sent = posted.at(-1);
    assert.equal(sent.task, 'flashcards');
    for (const l of listeners) l({ origin: host, source: globalThis.window.parent, data: { type: 'pipreader:answer', id: sent.id, ok: true, answer: 'Q: How do cells divide? A: Mitosis (page 1).', costMicros: '0', billing: 'free', freeLeft: 6, preview: true } });
    assert.match(await asked, /Mitosis/);
    assert.deepEqual(meta, { billing: 'free', freeLeft: 6, preview: true });
    const used = ghostChatMessage('free_limit');
    assert.match(used.text, /20 free messages are used \(they’re shared with Ghost Chat\)/); // one pool since 30 Nov 2026
    assert.equal(used.action, 'add-funds');
  } finally {
    delete globalThis.window;
  }
});
