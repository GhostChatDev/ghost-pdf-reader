// The pictures of photo layers (lib/layers.ts keeps only each one's id and size). A photo is kept as it is when it fits
// (at most 4096 px on its long side; 2048 px on a 4 GB phone, picture-quality.ts pictureCap), else made that size and
// compressed (WebP, or JPEG where the browser can't make WebP), then kept in this browser's IndexedDB:
// localStorage holds only about 5 MB, shared with every stroke, and a few photos would fill it.
import { useEffect, useState } from 'react';
import { downscaleSize } from './layers';

const DB_NAME = 'pipreader-layer-photos';
const STORE = 'photos';
export const PHOTO_FULL = 'No room on this device to keep this photo. Delete a photo layer or free some space, then try again.';
export const PHOTO_UNREADABLE = "That file isn't a picture this browser can open.";

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB failed to open'));
    request.onblocked = () => reject(new Error('IndexedDB is blocked'));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}
function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return openDb().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  }));
}

// Each photo's picture as an object URL, made once and shared by the page, the layer list and every zoom.
const urls = new Map<string, string>();
const remember = (id: string, blob: Blob) => { if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob)); return urls.get(id) as string; };
export const loadPhoto = (id: string) => run<Blob>('readonly', (store) => store.get(id) as IDBRequest<Blob>).catch(() => undefined);

export async function savePhoto(id: string, blob: Blob): Promise<void> {
  await run('readwrite', (store) => store.put(blob, id));
  remember(id, blob);
}
export async function deletePhoto(id: string): Promise<void> {
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
  await run('readwrite', (store) => store.delete(id)).catch(() => undefined);
}
async function photoUrl(id: string): Promise<string | undefined> {
  if (urls.has(id)) return urls.get(id);
  const blob = await loadPhoto(id);
  return blob ? remember(id, blob) : undefined;
}

// The URLs of these photos, as soon as they're read from the device.
export function usePhotoUrls(ids: string[]): Record<string, string> {
  const [, setTick] = useState(0);
  const key = ids.join(',');
  useEffect(() => {
    let alive = true;
    const missing = ids.filter((id) => !urls.has(id));
    if (missing.length) void Promise.all(missing.map(photoUrl)).then(() => { if (alive) setTick((t) => t + 1); });
    return () => { alive = false; };
  // The ids, not the array: a new array every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return Object.fromEntries(ids.flatMap((id) => (urls.has(id) ? [[id, urls.get(id) as string]] : [])));
}

// For an export: the pictures, decoded. Close them when done (4 GB phones).
export async function photoImages(ids: string[]): Promise<Map<string, ImageBitmap>> {
  const out = new Map<string, ImageBitmap>();
  for (const id of ids) {
    const blob = await loadPhoto(id);
    if (blob) { try { out.set(id, await createImageBitmap(blob)); } catch { /* unreadable: left out */ } }
  }
  return out;
}

const toBlob = (canvas: HTMLCanvasElement, type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
// A picked photo: the file itself when it already fits and shows upright; else made small enough to keep, compressed.
export async function preparePhoto(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  if (!file.type.startsWith('image/')) throw new Error(PHOTO_UNREADABLE);
  const { deviceMemory, jpegInfo, pictureCap } = await import('./picture-quality'); // only when a photo is added
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(PHOTO_UNREADABLE); });
  const { width, height } = downscaleSize(picture.width, picture.height, pictureCap(deviceMemory(), 2048));
  const upright = file.type !== 'image/jpeg' || jpegInfo(new Uint8Array(await file.arrayBuffer()))?.orientation === 1;
  if (width === picture.width && upright && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    picture.close();
    return { blob: file, width, height };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) { picture.close(); throw new Error(PHOTO_UNREADABLE); }
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, width, height);
  picture.close();
  let blob = await toBlob(canvas, 'image/webp');
  if (blob?.type !== 'image/webp') {
    // No WebP here: JPEG, with white where the picture was see-through (JPEG has no see-through).
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    blob = await toBlob(canvas, 'image/jpeg');
  }
  canvas.width = 0; // let go of the pixels now
  if (!blob) throw new Error(PHOTO_UNREADABLE);
  return { blob, width, height };
}
