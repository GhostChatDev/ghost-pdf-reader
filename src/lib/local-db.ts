// On-device library: files, drawings and edits live in this browser's IndexedDB.
// Nothing in this module touches the network. Clearing site data removes it all.
export type StoredDocument = {
  id: string;
  name: string;
  type: string;
  bytes: ArrayBuffer;
  favorite?: boolean;
  folder?: string;
  bookmarks?: number[];
  lastPage?: number;
  addedAt: number;
};

const DB_NAME = 'pipreader';
const DB_VERSION = 1;
export const DOCUMENT_STORE = 'documents';
export const DRAWING_STORE = 'drawings';

let opening: Promise<IDBDatabase> | null = null;

export function localDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!localDbAvailable()) return Promise.reject(new Error('This browser has no on-device storage (IndexedDB).'));
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DOCUMENT_STORE)) db.createObjectStore(DOCUMENT_STORE, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(DRAWING_STORE)) db.createObjectStore(DRAWING_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { opening = null; reject(request.error ?? new Error('On-device storage could not be opened.')); };
    });
  }
  return opening;
}

function run<T>(store: string, mode: IDBTransactionMode, action: (objects: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = action(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error ?? new Error('On-device storage failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('On-device storage was full or blocked.'));
  }));
}

export async function listStoredDocuments(): Promise<StoredDocument[]> {
  const all = await run<StoredDocument[]>(DOCUMENT_STORE, 'readonly', (store) => store.getAll() as IDBRequest<StoredDocument[]>);
  return (all ?? []).sort((a, b) => a.addedAt - b.addedAt);
}

export async function putStoredDocument(document: StoredDocument): Promise<void> {
  await run(DOCUMENT_STORE, 'readwrite', (store) => store.put(document));
}

/** Update only the small metadata fields (name, favorite, folder, bookmarks, last page). */
export async function updateStoredDocument(id: string, changes: Partial<Omit<StoredDocument, 'id' | 'bytes'>>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(DOCUMENT_STORE, 'readwrite');
    const store = transaction.objectStore(DOCUMENT_STORE);
    const request = store.get(id);
    request.onsuccess = () => { if (request.result) store.put({ ...request.result, ...changes, id }); };
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function deleteStoredDocument(id: string): Promise<void> {
  await run(DOCUMENT_STORE, 'readwrite', (store) => store.delete(id));
  const drawings = await loadStoredDrawings<unknown>();
  const keys = Object.keys(drawings).filter((key) => key.startsWith(`${id}:`));
  if (keys.length) await run(DRAWING_STORE, 'readwrite', (store) => { keys.forEach((key) => store.delete(key)); });
}

export async function loadStoredDrawings<T>(): Promise<Record<string, T>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const result: Record<string, T> = {};
    const transaction = db.transaction(DRAWING_STORE, 'readonly');
    const cursor = transaction.objectStore(DRAWING_STORE).openCursor();
    cursor.onsuccess = () => { const at = cursor.result; if (at) { result[String(at.key)] = at.value as T; at.continue(); } };
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function saveStoredPageDrawings<T>(pageKey: string, strokes: T[]): Promise<void> {
  if (!pageKey) return;
  await run(DRAWING_STORE, 'readwrite', (store) => (strokes.length ? store.put(strokes, pageKey) : store.delete(pageKey)));
}

/** Rebuild a File from stored bytes so the normal parser can reopen it after a refresh. */
export function storedToFile(document: StoredDocument): File {
  return new File([document.bytes], document.name, { type: document.type });
}
