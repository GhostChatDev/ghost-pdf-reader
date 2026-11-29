// On-device library: imported files, reading state and drawings live in this
// browser's IndexedDB. This module has no network code: nothing here is ever
// sent to a server. Clearing site data removes everything.
import type { Stroke } from './storage';

const DB_NAME = 'pipreader-library';
const DB_VERSION = 1;
const FILES = 'files';
const DRAWINGS = 'drawings';

export type StoredFile = {
  id: string;
  name: string;
  type: string;
  lastModified: number;
  blob: Blob;
  favorite?: boolean;
  folder?: string;
  bookmarks?: number[];
  lastPage?: number;
  addedAt: number;
};

function hasIndexedDb(): boolean {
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
        if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(DRAWINGS)) db.createObjectStore(DRAWINGS);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { dbPromise = null; reject(request.error ?? new Error('Could not open the on-device library.')); };
    });
  }
  return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = action(tx.objectStore(store));
    let result: T | undefined;
    if (request) request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error ?? new Error('On-device library error.'));
    tx.onabort = () => reject(tx.error ?? new Error('On-device library write was aborted (storage may be full).'));
  }));
}

export async function listFiles(): Promise<StoredFile[]> {
  try {
    const all = (await run<StoredFile[]>(FILES, 'readonly', (s) => s.getAll())) ?? [];
    return all.sort((a, b) => b.addedAt - a.addedAt);
  } catch {
    return [];
  }
}

export async function putFile(record: StoredFile): Promise<void> {
  await run(FILES, 'readwrite', (s) => s.put(record));
}

export async function updateFileMeta(id: string, meta: Partial<Pick<StoredFile, 'favorite' | 'folder' | 'bookmarks' | 'lastPage'>>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FILES, 'readwrite');
    const store = tx.objectStore(FILES);
    const get = store.get(id);
    get.onsuccess = () => { if (get.result) store.put({ ...get.result, ...meta }); };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteFile(id: string): Promise<void> {
  await run(FILES, 'readwrite', (s) => s.delete(id));
  const all = await loadAllDrawings();
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DRAWINGS, 'readwrite');
    for (const key of Object.keys(all)) if (key.startsWith(`${id}:`)) tx.objectStore(DRAWINGS).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** All drawings keyed by `${documentId}:${page}`. */
export async function loadAllDrawings(): Promise<Record<string, Stroke[]>> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const out: Record<string, Stroke[]> = {};
      const tx = db.transaction(DRAWINGS, 'readonly');
      const cursor = tx.objectStore(DRAWINGS).openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (c) { out[String(c.key)] = c.value as Stroke[]; c.continue(); }
      };
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return {};
  }
}

export async function putPageDrawings(pageKey: string, strokes: Stroke[]): Promise<void> {
  await run(DRAWINGS, 'readwrite', (s) => (strokes.length ? s.put(strokes, pageKey) : s.delete(pageKey)));
}

/** One-time move of drawings saved by older versions in localStorage. */
export async function migrateLegacyDrawings(legacy: Record<string, Stroke[]>): Promise<number> {
  const entries = Object.entries(legacy).filter(([, v]) => Array.isArray(v) && v.length);
  for (const [key, value] of entries) await putPageDrawings(key, value);
  return entries.length;
}
