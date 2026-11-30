import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWriteQueue, idsToDelete, matchHeld } from '../src/lib/librarySync.ts';

test('a delete queued after a slow first write runs after it, so a removed file is not written back', async () => {
  const enqueue = createWriteQueue();
  const store = new Map();
  const slowBytes = new Promise((resolve) => setTimeout(() => resolve('bytes'), 30));
  const write = enqueue(async () => { store.set('doc', await slowBytes); });
  const remove = enqueue(async () => { store.delete('doc'); });
  await Promise.all([write, remove]);
  assert.equal(store.has('doc'), false, 'the removed document must not be stored after both jobs ran');
});

test('a failed job does not stop the jobs queued after it (deletes still run after a full disk)', async () => {
  const enqueue = createWriteQueue();
  const done = [];
  await assert.rejects(enqueue(async () => { throw new Error('QuotaExceededError'); }));
  await enqueue(async () => { done.push('delete'); });
  assert.deepEqual(done, ['delete']);
});

test('jobs run in queue order', async () => {
  const enqueue = createWriteQueue();
  const order = [];
  await Promise.all([
    enqueue(() => new Promise((r) => setTimeout(() => { order.push('save'); r(); }, 20))),
    enqueue(async () => { order.push('meta'); }),
    enqueue(async () => { order.push('delete'); }),
  ]);
  assert.deepEqual(order, ['save', 'meta', 'delete']);
});

test('stored copies that could not be reopened (password PDFs) are not deleted', () => {
  assert.deepEqual(idsToDelete(['a', 'locked', 'gone'], ['a'], ['locked']), ['gone']);
});

test('reopening a locked PDF matches its held record by file name and size', () => {
  const held = [{ id: 'x', fileName: 'secret.pdf', size: 120 }];
  assert.equal(matchHeld(held, 'secret.pdf', 120)?.id, 'x');
  assert.equal(matchHeld(held, 'secret.pdf', 121), undefined);
});
