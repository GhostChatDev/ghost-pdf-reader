// PipReader and Ghost Chat as one product (the owner, 30 Nov 2026: "make them connect make them 1"). Ghost Chat's
// "Open in PipReader" button hands PipReader the file itself, by message (its bytes, never a link): PipReader takes it
// only from the Ghost Chat page that holds it, says when it's ready for one, adds the file to its library and opens it
// (or opens the copy it already has, with its drawings).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const host = 'https://ghostchat.tech';
const parent = { postMessage() {} };
const bytes = () => new TextEncoder().encode('%PDF-1.4 a small test file').buffer;
const msg = (data, extra = {}) => ({ origin: host, source: parent, data, ...extra });

test('a file is taken only from the Ghost Chat page that holds PipReader, in the right shape', async () => {
  const { fileFromGhostChat } = await import('../src/lib/ghostchat.ts');
  const file = fileFromGhostChat(msg({ type: 'ghostchat:open-file', name: 'Lease.pdf', mime: 'application/pdf', bytes: bytes() }), host, parent);
  assert.ok(file instanceof File);
  assert.equal(file.name, 'Lease.pdf');
  assert.equal(file.type, 'application/pdf');
  assert.equal(new TextDecoder().decode(await file.arrayBuffer()), '%PDF-1.4 a small test file');

  const good = { type: 'ghostchat:open-file', name: 'Lease.pdf', mime: 'application/pdf', bytes: bytes() };
  assert.equal(fileFromGhostChat(msg(good, { origin: 'https://evil.example' }), host, parent), null, 'another site');
  assert.equal(fileFromGhostChat(msg(good, { source: {} }), host, parent), null, 'another window');
  assert.equal(fileFromGhostChat(msg(good), null, parent), null, 'PipReader on its own: no Ghost Chat');
  assert.equal(fileFromGhostChat(msg({ ...good, type: 'pipreader:answer' }), host, parent), null);
  assert.equal(fileFromGhostChat(msg({ ...good, bytes: 'https://ghostchat.tech/file.pdf' }), host, parent), null, 'bytes only, never a link');
  assert.equal(fileFromGhostChat(msg({ ...good, bytes: new ArrayBuffer(0) }), host, parent), null, 'an empty file');
  assert.equal(fileFromGhostChat(msg({ ...good, name: '' }), host, parent), null);
  assert.equal(fileFromGhostChat(msg(null), host, parent), null);
});

test('the name is kept plain: no folders, no control characters, not too long', async () => {
  const { fileFromGhostChat } = await import('../src/lib/ghostchat.ts');
  const named = (name) => fileFromGhostChat(msg({ type: 'ghostchat:open-file', name, bytes: bytes() }), host, parent)?.name;
  assert.equal(named('../../etc/notes.md'), '.. .. etc notes.md');
  assert.equal(named('Re\u0000port\n.pdf'), 'Re port .pdf');
  assert.equal(named(`${'a'.repeat(300)}.png`).length, 200);
  assert.ok(named(`${'a'.repeat(300)}.png`).endsWith('.png'), 'the type stays at the end');
});

test('PipReader tells only the Ghost Chat page that it is ready for a file', async () => {
  const posted = [];
  globalThis.window = { parent: { postMessage: (message, origin) => posted.push({ message, origin }) } };
  try {
    const { sayReady } = await import('../src/lib/ghostchat.ts');
    sayReady(host);
    assert.deepEqual(posted, [{ message: { type: 'pipreader:ready' }, origin: host }]);
  } finally {
    delete globalThis.window;
  }
});

test('the app listens only inside Ghost Chat, opens handed files once the library is back, and reuses a copy it has', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /const host = ghostChatHost\(\);\s*if \(!host\) return;/);
  assert.match(app, /fileFromGhostChat\(event, host, window\.parent\)/);
  assert.match(app, /sayReady\(host\);/);
  assert.match(app, /if \(!restored \|\| !handed\.length\) return;/, 'waits for the library, so a file it already has is found');
  assert.match(app, /const id = await documentIdOf\(file\);/);
  assert.match(app, /if \(documents\.some\(\(doc\) => doc\.id === id\)\) openDocument\(id\);/);
  assert.match(app, /if \(fresh\.length\) await importFiles\(fresh\);/, 'new files go through the same import as Choose files');
  const docs = readFileSync('src/lib/documents.ts', 'utf8');
  assert.match(docs, /const id = await documentIdOf\(file\);/, 'one way to name a document, so the copy is found');
});
