// On-device library: files, reading state and annotations live in this browser's
// IndexedDB. Nothing here is ever sent over the network.
import type { Stroke } from './storage';

export type StoredDocument = {
  id: string;
  name: string;
  file: Blob;
  fileName: string;
  favorite?: boolean;
  bookmarks?: number[];
  lastPage?: number;
  addedAt: number;
};

const DB_NAME = 'pipreader-library';
const DB_VERSION = 1;
const DOCS = 'documents';
const META = 'meta';
const DRAWINGS_KEY = 'drawings';

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined';
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (!hasIndexedDb()) return Promise.reject(new Error('IndexedDB is not available in this browser.'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DOCS)) db.createObjectStore(DOCS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { dbPromise = null; reject(request.error ?? new Error('Could not open the on-device library.')); };
    });
  }
  return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error ?? new Error('On-device storage failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('On-device storage was aborted (storage may be full).'));
  }));
}

export async function listStoredDocuments(): Promise<StoredDocument[]> {
  if (!hasIndexedDb()) return [];
  const all = (await run<StoredDocument[]>(DOCS, 'readonly', (s) => s.getAll())) ?? [];
  return all.sort((a, b) => a.addedAt - b.addedAt);
}

export async function putStoredDocument(doc: StoredDocument): Promise<void> {
  if (!hasIndexedDb()) return;
  await run(DOCS, 'readwrite', (s) => s.put(doc));
}

export async function deleteStoredDocument(id: string): Promise<void> {
  if (!hasIndexedDb()) return;
  await run(DOCS, 'readwrite', (s) => s.delete(id));
}

export async function loadStoredDrawings(): Promise<Record<string, Stroke[]>> {
  if (!hasIndexedDb()) return {};
  return (await run<Record<string, Stroke[]>>(META, 'readonly', (s) => s.get(DRAWINGS_KEY))) ?? {};
}

export async function saveStoredDrawings(drawings: Record<string, Stroke[]>): Promise<void> {
  if (!hasIndexedDb()) return;
  await run(META, 'readwrite', (s) => s.put(drawings, DRAWINGS_KEY));
}

/** Sync the open library to IndexedDB: upsert what is open, delete what was closed. */
export async function syncLibrary(docs: { id: string; name: string; file?: File; favorite?: boolean; bookmarks?: number[]; lastPage?: number }[]): Promise<void> {
  if (!hasIndexedDb()) return;
  const stored = await listStoredDocuments();
  const keep = new Set(docs.map((d) => d.id));
  const byId = new Map(stored.map((d) => [d.id, d]));
  for (const old of stored) if (!keep.has(old.id)) await deleteStoredDocument(old.id);
  for (const doc of docs) {
    const previous = byId.get(doc.id);
    const file = doc.file ?? previous?.file;
    if (!file) continue;
    await putStoredDocument({
      id: doc.id, name: doc.name, file, fileName: doc.file?.name ?? previous?.fileName ?? doc.name,
      favorite: doc.favorite, bookmarks: doc.bookmarks, lastPage: doc.lastPage, addedAt: previous?.addedAt ?? Date.now(),
    });
  }
}
