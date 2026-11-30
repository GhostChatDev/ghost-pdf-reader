// On-device library: each opened file's bytes and reading state live in this
// browser's IndexedDB, so the library survives a refresh and closing the app.
// Nothing here talks to the network.

export type StoredMeta = {
  id: string;
  name: string;
  favorite: boolean;
  folder: string;
  bookmarks: number[];
  lastPage: number;
  openedAt?: number;
  order: number;
};

export type StoredDocument = StoredMeta & {
  fileName: string;
  type: string;
  bytes: ArrayBuffer;
};

const DB_NAME = 'pipreader-library';
const STORE = 'documents';

export const STORAGE_PROBLEM = 'This browser cannot keep your library on this device (storage is unavailable or full). Files stay open in this tab only and will be gone after a refresh.';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    let request: IDBOpenDBRequest;
    try { request = indexedDB.open(DB_NAME, 1); } catch (error) { reject(error); return; }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB failed to open'));
    request.onblocked = () => reject(new Error('IndexedDB is blocked'));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let result: T | undefined;
    const request = work(tx.objectStore(STORE));
    if (request) request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  }));
}

export async function loadLibrary(): Promise<StoredDocument[]> {
  const all = (await run<StoredDocument[]>('readonly', (store) => store.getAll())) ?? [];
  return all.sort((a, b) => a.order - b.order);
}

export async function saveDocument(record: StoredDocument): Promise<void> {
  await run('readwrite', (store) => store.put(record));
}

/** Updates only the reading state; the stored bytes are kept as they are. */
export async function saveMeta(meta: StoredMeta): Promise<void> {
  await run('readwrite', (store) => {
    const request = store.get(meta.id);
    request.onsuccess = () => {
      const current = request.result as StoredDocument | undefined;
      if (current) store.put({ ...current, ...meta });
    };
  });
}

export async function deleteDocument(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
}
