// On-device library: imported files, reading state and drawings live in this
// browser's IndexedDB. This module has no network code; nothing here is ever
// sent to a server. Clearing site data removes everything.
import type { Stroke } from './storage';

export const DB_NAME = 'pipreader-library';
const DB_VERSION = 1;
const FILES = 'files';
const DRAWINGS = 'drawings';

export type StoredFile = {
  id: string;
  name: string;
  type: string;
  blob: Blob;
  addedAt: number;
  favorite?: boolean;
  folder?: string;
  bookmarks?: number[];
  lastPage?: number;
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is not available in this browser.'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(DRAWINGS)) db.createObjectStore(DRAWINGS);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { dbPromise = null; reject(request.error ?? new Error('The on-device library could not be opened.')); };
    });
  }
  return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error ?? new Error('The on-device library could not be saved.'));
    tx.onabort = () => reject(tx.error ?? new Error('The on-device library ran out of space.'));
  }));
}

export async function listFiles(): Promise<StoredFile[]> {
  const all = (await run<StoredFile[]>(FILES, 'readonly', (s) => s.getAll())) ?? [];
  return all.sort((a, b) => a.addedAt - b.addedAt);
}

export async function putFile(record: StoredFile): Promise<void> {
  await run(FILES, 'readwrite', (s) => s.put(record));
}

/** Update reading state (favourite, bookmarks, last page, name) without rewriting the file bytes' identity. */
export async function updateFileMeta(id: string, meta: Partial<Omit<StoredFile, 'id' | 'blob'>>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FILES, 'readwrite');
    const store = tx.objectStore(FILES);
    const get = store.get(id);
    get.onsuccess = () => { if (get.result) store.put({ ...get.result, ...meta, id }); };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteFile(id: string): Promise<void> {
  await run(FILES, 'readwrite', (s) => s.delete(id));
  const all = await loadAllDrawings();
  const stale = Object.keys(all).filter((key) => key.startsWith(`${id}:`));
  if (stale.length) await run(DRAWINGS, 'readwrite', (s) => { stale.forEach((key) => s.delete(key)); });
}

export async function putPageDrawings(pageKey: string, strokes: Stroke[]): Promise<void> {
  if (!pageKey) return;
  await run(DRAWINGS, 'readwrite', (s) => (strokes.length ? s.put(strokes, pageKey) : s.delete(pageKey)));
}

export async function loadAllDrawings(): Promise<Record<string, Stroke[]>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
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
}

/** Copy drawings saved by older versions (localStorage) into IndexedDB once. */
export async function migrateDrawings(legacy: Record<string, Stroke[]>): Promise<Record<string, Stroke[]>> {
  const current = await loadAllDrawings();
  const missing = Object.entries(legacy).filter(([key, value]) => !(key in current) && Array.isArray(value) && value.length);
  if (missing.length) await run(DRAWINGS, 'readwrite', (s) => { missing.forEach(([key, value]) => s.put(value, key)); });
  return { ...Object.fromEntries(missing), ...current };
}
