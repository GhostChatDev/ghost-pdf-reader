// Keeps the reader's library in this browser's IndexedDB so it survives a refresh.
// Everything here is on-device: no function in this file uses the network.
import { parseDocument } from './documents';
import type { ReaderDocument } from './documents';
import type { Stroke } from '../components/DrawingTools';
import {
  deleteStoredDocument, listStoredDocuments, loadStoredDrawings, localDbAvailable,
  putStoredDocument, saveStoredPageDrawings, storedToFile, updateStoredDocument,
} from './local-db';
import { loadDrawings, localSet, DRAWINGS_STORAGE_KEY } from './storage';

export type RestoredLibrary = { documents: ReaderDocument[]; drawings: Record<string, Stroke[]>; errors: string[] };

/** Reopen every stored file with the normal parser, keeping its saved id and metadata. */
export async function restoreLibrary(): Promise<RestoredLibrary> {
  if (!localDbAvailable()) return { documents: [], drawings: {}, errors: [] };
  const stored = await listStoredDocuments();
  const documents: ReaderDocument[] = [];
  const errors: string[] = [];
  for (const item of stored) {
    try {
      const parsed = await parseDocument(storedToFile(item));
      documents.push({ ...parsed, id: item.id, name: item.name, favorite: item.favorite ?? false, folder: item.folder ?? 'General', bookmarks: item.bookmarks ?? [], lastPage: item.lastPage ?? 1 });
    } catch (reason) {
      errors.push(`${item.name}: ${reason instanceof Error ? reason.message : 'could not be reopened.'}`);
    }
  }
  // One-time move of drawings made before IndexedDB storage existed.
  const legacy = loadDrawings<Stroke[]>();
  for (const [key, strokes] of Object.entries(legacy)) await saveStoredPageDrawings(key, strokes);
  if (Object.keys(legacy).length) localSet(DRAWINGS_STORAGE_KEY, {});
  const drawings = await loadStoredDrawings<Stroke[]>();
  return { documents, drawings, errors };
}

/** Save a newly opened file's original bytes on this device. */
export async function persistDocument(document: ReaderDocument, file: File): Promise<void> {
  if (!localDbAvailable()) return;
  await putStoredDocument({
    id: document.id, name: document.name, type: file.type || 'application/octet-stream', bytes: await file.arrayBuffer(),
    favorite: document.favorite, folder: document.folder, bookmarks: document.bookmarks, lastPage: document.lastPage, addedAt: Date.now(),
  });
}

/** The file to keep for a document that is not backed by a picked File (a duplicate of a text document). */
export function fileFor(document: ReaderDocument): File {
  return document.file ?? new File([document.text], document.name, { type: 'text/plain' });
}

export async function persistMetadata(documents: ReaderDocument[]): Promise<void> {
  if (!localDbAvailable()) return;
  for (const doc of documents) {
    await updateStoredDocument(doc.id, { name: doc.name, favorite: doc.favorite, folder: doc.folder, bookmarks: doc.bookmarks, lastPage: doc.lastPage });
  }
}

export async function forgetDocument(id: string): Promise<void> {
  if (localDbAvailable()) await deleteStoredDocument(id);
}

export async function persistPageDrawings(pageKey: string, strokes: Stroke[]): Promise<void> {
  if (localDbAvailable()) await saveStoredPageDrawings(pageKey, strokes);
}
