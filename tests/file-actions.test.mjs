// The most-used file actions (the owner, 30 Nov 2026: "Add a delete files. And save files. Input image, all features
// that most used"): Delete forgets everything PipReader kept of a file on this device, Save a copy downloads the file
// as it was opened, and Share hands it to the device's share sheet where it has one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canShareFile, forgetDocument, isPageOf, saveCopy, shareFile } from '../src/lib/file-actions.ts';

// Ids are `<name>:<size>:<hash>` (lib/documents.ts), so they have colons of their own; a duplicate is `<id>-copy-<n>`.
const A = 'Notes (draft).pdf:2048:k3j9';
const B = 'Other.pdf:999:zz1';
const COPY = `${A}-copy-1700000000000`;
const layer = (id, photo) => ({ id, name: id, visible: true, ...(photo ? { photo: { id: photo, width: 10, height: 10 } } : {}) });
const page = (...layers) => ({ layers, active: layers[0].id });

function fakeStores({ drawings, layers }) {
  const calls = { deleteCopy: [], deletePhoto: [], session: [] };
  const store = { drawings: structuredClone(drawings), layers: structuredClone(layers) };
  return {
    calls, store,
    stores: {
      deleteCopy: async (id) => { calls.deleteCopy.push(id); },
      loadDrawings: () => structuredClone(store.drawings),
      saveDrawings: (all) => { store.drawings = all; },
      loadLayers: () => structuredClone(store.layers),
      saveLayers: (all) => { store.layers = all; },
      deletePhoto: async (id) => { calls.deletePhoto.push(id); },
      forgetSession: (keys) => { calls.session.push(...keys); },
    },
  };
}

test('a page key belongs to a file only when a page number follows its id', () => {
  assert.equal(isPageOf(A, `${A}:1`), true);
  assert.equal(isPageOf(A, `${A}:12`), true);
  assert.equal(isPageOf(A, `${COPY}:1`), false, 'its duplicate is another file');
  assert.equal(isPageOf(A, `${B}:1`), false);
  assert.equal(isPageOf('Notes (draft).pdf:2048', `${A}:1`), false, 'part of an id is not the id');
  assert.equal(isPageOf(A, A), false);
  assert.equal(isPageOf(A, `${A}:`), false);
});

test('Delete forgets the stored copy, the drawings and layers of every page, and their photos', async () => {
  const { stores, calls, store } = fakeStores({
    drawings: { [`${A}:1`]: [{ id: 's1' }], [`${A}:7`]: [{ id: 's2' }], [`${B}:1`]: [{ id: 's3' }], [`${COPY}:1`]: [{ id: 's4' }] },
    layers: { [`${A}:1`]: page(layer('base'), layer('l2', 'photo-a1')), [`${A}:3`]: page(layer('base', 'photo-a3')), [`${B}:1`]: page(layer('base'), layer('l9', 'photo-b')) },
  });
  const result = await forgetDocument({ id: A, instanceId: 'inst-1' }, stores);
  assert.deepEqual(calls.deleteCopy, [A], 'its stored copy and reading state go');
  assert.deepEqual(Object.keys(store.drawings).sort(), [`${B}:1`, `${COPY}:1`].sort(), 'its drawings go, others stay');
  assert.deepEqual(Object.keys(store.layers), [`${B}:1`], 'its layers go, others stay');
  assert.deepEqual(calls.deletePhoto.sort(), ['photo-a1', 'photo-a3'], 'the photos its layers point to go');
  assert.deepEqual(calls.session.sort(), [`pipreader.consent.inst-1`, `pipreader.history.inst-1`, `pipreader.pos.${A}`].sort(), 'its place and Ask Pip chat in this tab go');
  assert.deepEqual(result.drawings, store.drawings, 'what is left, for the app to show');
  assert.deepEqual(result.layers, store.layers);
});

test('a photo another file still shows is kept', async () => {
  const { stores, calls } = fakeStores({ drawings: {}, layers: { [`${A}:1`]: page(layer('base', 'shared')), [`${B}:2`]: page(layer('base', 'shared')) } });
  await forgetDocument({ id: A }, stores);
  assert.deepEqual(calls.deletePhoto, []);
});

test('a file with nothing drawn is still deleted, and nothing else is touched', async () => {
  const drawings = { [`${B}:1`]: [{ id: 's3' }] };
  const { stores, calls, store } = fakeStores({ drawings, layers: {} });
  await forgetDocument({ id: A }, stores);
  assert.deepEqual(calls.deleteCopy, [A]);
  assert.deepEqual(store.drawings, drawings);
  assert.deepEqual(calls.deletePhoto, []);
});

test('when the stored copy cannot be deleted, the photos still go and the caller hears about it', async () => {
  const { stores, calls } = fakeStores({ drawings: {}, layers: { [`${A}:1`]: page(layer('base', 'p1')) } });
  stores.deleteCopy = async () => { throw new Error('IndexedDB is blocked'); };
  await assert.rejects(forgetDocument({ id: A }, stores), /blocked/);
  assert.deepEqual(calls.deletePhoto, ['p1']);
});

test('Save a copy downloads the file itself, under its own name', () => {
  const file = new File([new Uint8Array([37, 80, 68, 70])], 'Contract 2026.pdf', { type: 'application/pdf' });
  const clicked = [];
  const revoked = [];
  const env = {
    URL: { createObjectURL: (blob) => { assert.equal(blob, file, 'the original bytes, not a re-made file'); return 'blob:copy-1'; }, revokeObjectURL: (url) => revoked.push(url) },
    document: {
      body: { appendChild: () => {} },
      createElement: (tag) => { assert.equal(tag, 'a'); const link = { style: {}, click() { clicked.push({ href: this.href, download: this.download }); }, remove() {} }; return link; },
    },
    later: (fn) => fn(),
  };
  saveCopy(file, env);
  assert.deepEqual(clicked, [{ href: 'blob:copy-1', download: 'Contract 2026.pdf' }]);
  assert.deepEqual(revoked, ['blob:copy-1'], 'the link is let go afterwards');
});

test('Share is offered only where the device can share this file', () => {
  const file = new File(['hi'], 'notes.md', { type: 'text/markdown' });
  assert.equal(canShareFile(file, undefined), false, 'no navigator');
  assert.equal(canShareFile(file, {}), false, 'a desktop browser without Web Share');
  assert.equal(canShareFile(file, { share: async () => {}, canShare: () => false }), false, 'shares links but not files');
  assert.equal(canShareFile(file, { canShare: () => true }), false, 'canShare without share');
  assert.equal(canShareFile(file, { share: async () => {}, canShare: () => { throw new TypeError('bad'); } }), false);
  assert.equal(canShareFile(undefined, { share: async () => {}, canShare: () => true }), false, 'nothing to share');
  let asked;
  assert.equal(canShareFile(file, { share: async () => {}, canShare: (data) => { asked = data; return true; } }), true, 'a phone');
  assert.deepEqual(asked.files, [file]);
});

test('Share hands over the file; a cancelled share is quiet', async () => {
  const file = new File(['hi'], 'notes.md', { type: 'text/markdown' });
  let shared;
  assert.equal(await shareFile(file, { share: async (data) => { shared = data; } }), 'shared');
  assert.deepEqual(shared.files, [file]);
  const abort = Object.assign(new Error('Share canceled'), { name: 'AbortError' });
  assert.equal(await shareFile(file, { share: async () => { throw abort; } }), 'cancelled');
  assert.equal(await shareFile(file, { share: async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); } }), 'failed');
  assert.equal(await shareFile(file, {}), 'failed');
});
