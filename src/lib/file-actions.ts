// The most-used file actions (the owner, 30 Nov 2026: "Add a delete files. And save files ... all features that most
// used"): Delete forgets everything PipReader kept of a file on this device, Save a copy downloads the file as it was
// opened, and Share hands it to the device's share sheet where there is one. No imports, so its tests load it directly.

type LayersLike = { layers: Array<{ photo?: { id: string } }> };

// The drawings and layers are kept per page, as `<id>:<page>`. An id has colons of its own (name:size:hash), and a
// duplicate's is `<id>-copy-<n>`: a key is this file's only when what follows its id is a page number.
export function isPageOf(id: string, key: string): boolean {
  return key.startsWith(`${id}:`) && /^\d+$/.test(key.slice(id.length + 1));
}

export type ForgetStores<D, L extends LayersLike> = {
  deleteCopy: (id: string) => Promise<void>; // the stored copy and its reading state (lib/libraryStore.ts)
  loadDrawings: () => Record<string, D>;
  saveDrawings: (all: Record<string, D>) => void;
  loadLayers: () => Record<string, L>;
  saveLayers: (all: Record<string, L>) => void;
  deletePhoto: (id: string) => Promise<void>; // a photo layer's picture (lib/layer-photos.ts)
  forgetSession?: (keys: string[]) => void; // its place and its Ask Pip chat in this tab
};

// Delete: the file's stored copy, its drawings and layers on every page, and the photos those layers show (unless
// another file's layer shows the same one). Hands back what is left, for the app to show.
export async function forgetDocument<D, L extends LayersLike>(doc: { id: string; instanceId?: string }, stores: ForgetStores<D, L>): Promise<{ drawings: Record<string, D>; layers: Record<string, L> }> {
  const { id } = doc;
  const others = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([key]) => !isPageOf(id, key)));
  const photosOf = (l: L) => l.layers.flatMap((layer) => (layer.photo ? [layer.photo.id] : []));
  const allLayers = stores.loadLayers();
  const drawings = others(stores.loadDrawings());
  const layers = others(allLayers);
  const kept = new Set(Object.values(layers).flatMap(photosOf));
  const photos = new Set(Object.entries(allLayers).filter(([key]) => isPageOf(id, key)).flatMap(([, l]) => photosOf(l)).filter((photo) => !kept.has(photo)));
  stores.saveDrawings(drawings);
  stores.saveLayers(layers);
  stores.forgetSession?.([`pipreader.pos.${id}`, ...(doc.instanceId ? [`pipreader.history.${doc.instanceId}`, `pipreader.consent.${doc.instanceId}`] : [])]);
  const done = await Promise.allSettled([stores.deleteCopy(id), ...[...photos].map((photo) => stores.deletePhoto(photo))]);
  const failed = done.find((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failed) throw failed.reason;
  return { drawings, layers };
}

type SaveEnv = {
  URL: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  document: { body: { appendChild: (node: never) => unknown }; createElement: (tag: 'a') => { href: string; download: string; style: { display?: string }; click: () => void; remove: () => void } };
  later?: (fn: () => void) => void;
};

// Save a copy: the very bytes that were opened (a picture stays the picture, a text file its text), under their name.
export function saveCopy(file: File, env: SaveEnv = { URL, document: document as unknown as SaveEnv['document'] }): void {
  const url = env.URL.createObjectURL(file);
  const link = env.document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.style.display = 'none';
  env.document.body.appendChild(link as never);
  link.click();
  link.remove();
  (env.later ?? ((fn) => window.setTimeout(fn, 10_000)))(() => env.URL.revokeObjectURL(url));
}

type ShareNav = { canShare?: (data: ShareData) => boolean; share?: (data: ShareData) => Promise<void> };

// Share where the device can share this file (phones, mostly); elsewhere it isn't offered.
export function canShareFile(file: File | undefined, nav: ShareNav | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  try { return Boolean(file && nav?.share && nav.canShare?.({ files: [file] })); } catch { return false; }
}

// 'cancelled' when the person closed the share sheet: nothing to say then.
export async function shareFile(file: File, nav: ShareNav = navigator): Promise<'shared' | 'cancelled' | 'failed'> {
  try {
    if (!nav.share) return 'failed';
    await nav.share({ files: [file] });
    return 'shared';
  } catch (error) {
    return (error as { name?: string })?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}
