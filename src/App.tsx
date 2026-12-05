import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { undoRedoKey } from './lib/keys';
import { clampZoom, isPicture, zoomOut, zoomOutFloor } from './lib/fit';
import { addPhotoLayer, defaultLayers, LAYERS_STORAGE_KEY, loadAllLayers, removeLayer, savePageLayers, type Layers } from './lib/layers';
import { deletePhoto, PHOTO_FULL, PHOTO_UNREADABLE, preparePhoto, savePhoto } from './lib/layer-photos';
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, ChevronLeft, ChevronRight, Download, FileDown, FileText, FolderOpen, ListTree, Menu, MessageSquareText, House, BookOpen, Ellipsis, PenLine, Minus, MoveHorizontal, Plus, RotateCw, Search, Settings as SettingsIcon, Share2, ShieldCheck, Trash2, Volume2, X } from 'lucide-react';
import OutlinePanel from './components/OutlinePanel';
import './reader-tools.css';
import './theme.css';
import './reader-chrome.css';
import LofiButton from './components/LofiButton';
import AskDocumentPanel from './components/AskDocumentPanel';
import ReadAloudBar, { type ReadStart } from './components/ReadAloudBar';
import ContinueReading from './components/ContinueReading';
import { timeAgo } from './lib/progress';
import PdfViewer, { ScanNote } from './components/PdfViewer';
import Mascot from './components/Mascot';
import ExportDialog from './components/ExportDialog';
import ExportMarkedPage from './components/ExportMarkedPage';
import PageDesigner from './components/PageDesigner';
import { InstallPrompt } from './components/InstallPrompt';
import SettingsPanel from './components/SettingsPanel';
import { useKeepAwake } from './components/useKeepAwake';
import { loadSettings, saveSettings, type Settings } from './lib/settings';
import { DrawingToolbar } from './components/DrawingTools';
import type { DrawingTool, Stroke } from './components/DrawingTools';
import { accept, documentIdOf, EngineLoadError, fetchDocumentFromUrl, matchingPage, matchingSnippets, parseDocument, readingNote } from './lib/documents';
import { fileFromGhostChat, ghostChatHost, sayReady } from './lib/ghostchat';
import type { ReaderDocument } from './lib/documents';
import { importEach } from './lib/pdf-layout';
import { DRAWINGS_STORAGE_KEY, loadDrawings, lastRun, localSet, savePageDrawings, sessionGet, sessionSet } from './lib/storage';
import { maxFileLabel, textOfPage } from './lib/search';
import { canShareFile, forgetDocument, saveCopy, shareFile } from './lib/file-actions';
import { deleteDocument, loadLibrary, saveDocument, saveMeta, STORAGE_PROBLEM } from './lib/libraryStore';
import type { StoredMeta } from './lib/libraryStore';
import { createWriteQueue, matchHeld } from './lib/librarySync';

type Panel = 'import' | 'privacy' | 'export' | '';

function metaOf(doc: { id: string; name: string; favorite?: boolean; folder?: string; bookmarks?: number[]; lastPage?: number; openedAt?: number }, order: number): StoredMeta {
  return { id: doc.id, name: doc.name, favorite: Boolean(doc.favorite), folder: doc.folder ?? 'General', bookmarks: doc.bookmarks ?? [], lastPage: doc.lastPage ?? 1, order, ...(doc.openedAt ? { openedAt: doc.openedAt } : {}) };
}

export default function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [documents, setDocuments] = useState<ReaderDocument[]>([]);
  const [activeId, setActiveId] = useState('');
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [pageText, setPageText] = useState('');
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<Panel>('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  // The library like Claude's chat list (the owner, 30 Nov 2026): ☰ opens it as a drawer on a phone; where it fits beside
  // the page (an iPad, also in portrait, and a Mac) ☰ folds the sidebar away and back, remembered on the device.
  const [libraryHidden, setLibraryHidden] = useState(() => { try { return localStorage.getItem('pipreader.libraryHidden') === '1'; } catch { return false; } });
  // A phone on its side (wide but short) keeps the drawer: the page needs the width there (reader-chrome.css).
  const wide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 761px) and (min-height: 501px)').matches;
  const toggleLibrary = () => {
    if (!wide()) { setLibraryOpen((open) => !open); return; }
    setLibraryHidden((hidden) => { try { localStorage.setItem('pipreader.libraryHidden', hidden ? '0' : '1'); } catch { /* storage off: for now */ } return !hidden; });
  };
  const libraryShown = wide() ? !libraryHidden : libraryOpen;
  // The app itself never zooms (the owner: "remove the zoom on page"): only the file does, with its own pinch
  // (usePinchZoom handles the page and stops these). A trackpad pinch or Safari's pinch anywhere else does nothing.
  useEffect(() => {
    const wheel = (event: WheelEvent) => { if (event.ctrlKey || event.metaKey) event.preventDefault(); };
    const gesture = (event: Event) => event.preventDefault();
    document.addEventListener('wheel', wheel, { passive: false });
    document.addEventListener('gesturestart', gesture);
    document.addEventListener('gesturechange', gesture);
    return () => { document.removeEventListener('wheel', wheel); document.removeEventListener('gesturestart', gesture); document.removeEventListener('gesturechange', gesture); };
  }, []);
  // Settings (lib/settings.ts): kept on this device; the engine, the zoom, the reader and read aloud read them.
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const changeSettings = (next: Settings) => { setSettings(next); saveSettings(next); };
  const drawingSettings = { fingerDraws: settings.fingerDraws, penOnlyAfterPen: settings.penOnlyAfterPen, twoFingerMove: settings.twoFingerMove, twoFingerUndo: settings.twoFingerUndo, pressure: settings.pressure, sideButtonErases: settings.sideButtonErases, pinchZoom: settings.pinchZoom };
  const [tool, setTool] = useState<DrawingTool>('select');
  const [color, setColor] = useState('#172a26');
  const [size, setSize] = useState(6);
  const [opacity, setOpacity] = useState(0.85);
  const [drawings, setDrawings] = useState<Record<string, Stroke[]>>(() => loadDrawings());

  const [viewMode, setViewMode] = useState<'single' | 'continuous' | 'two-page'>('single');
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const [readOpen, setReadOpen] = useState(false);
  const [readFrom, setReadFrom] = useState<ReadStart | null>(null); // "Read from here": where the bar starts
  // When each file was last opened (kept on the device with its reading state): the home screen and the library say so.
  // A list of its own: stamping the open document itself would make its page start drawing again mid-draw.
  const [opened, setOpened] = useState<Record<string, number>>({});
  useEffect(() => {
    if (activeId) setOpened((now) => ({ ...now, [activeId]: Date.now() }));
  }, [activeId]);
  const [sheet, setSheet] = useState<'' | 'pages' | 'more'>(''); // phones: the Pages and More sheets
  const [drawOpen, setDrawOpen] = useState(false); // the drawing tools show only while drawing
  const toggleDraw = () => { if (drawOpen) setTool('select'); setDrawOpen(!drawOpen); setSheet(''); };
  useEffect(() => { if (!settings.editTools) { setDrawOpen(false); setTool('select'); } }, [settings.editTools]); // a reader only
  const [designerOpen, setDesignerOpen] = useState(false);
  const [askAfterImport, setAskAfterImport] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showIntro, setShowIntro] = useState(() => { try { return localStorage.getItem('pipreader.introSeen') !== '1'; } catch { return true; } });
  const finishIntro = () => { setShowIntro(false); try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* storage unavailable: intro shows again next visit */ } };
  const [aiAnswer, setAiAnswer] = useState('');
  const [rotation, setRotation] = useState(0);
  const [fitToken, setFitToken] = useState(0);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [hitQuery, setHitQuery] = useState('');
  const [pageInput, setPageInput] = useState('1');
  const [pdfPassword, setPdfPassword] = useState('');
  const [sharedUrl, setSharedUrl] = useState('');
  const [libraryFilter, setLibraryFilter] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => sessionGet<string>('pipreader.theme', 'light') === 'dark' ? 'dark' : 'light');

  useEffect(() => {
    sessionSet('pipreader.theme', theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (!event.key || event.key === DRAWINGS_STORAGE_KEY) {
        setDrawings(loadDrawings());
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // On-device library (IndexedDB): restore on start, then keep every change in sync.
  const [restored, setRestored] = useState(false);
  // Locked stored copies, shown in the library so their saved copy can be removed (heldRecords, below).
  const [locked, setLocked] = useState<Array<StoredMeta & { fileName: string; size: number }>>([]);
  const storedMeta = useRef<Map<string, string>>(new Map());
  const storageWarned = useRef(false);
  const storageBroken = useRef(false);
  // All storage jobs run one after another, so a slow first write can't land after a later update or delete.
  const enqueue = useRef(createWriteQueue()).current;
  // Stored copies that could not be reopened (e.g. password-protected PDFs): kept, never auto-deleted.
  const heldRecords = useRef<Array<StoredMeta & { fileName: string; size: number }>>([]);
  const warnStorage = useCallback(() => {
    storageBroken.current = true;
    if (storageWarned.current) return;
    storageWarned.current = true;
    setError(STORAGE_PROBLEM);
  }, []);
  // Remove a locked copy from this device: its stored bytes and reading state are deleted.
  const removeLocked = useCallback((id: string) => {
    heldRecords.current = heldRecords.current.filter((r) => r.id !== id);
    setLocked([...heldRecords.current]);
    forget({ id });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let cancelled = false;
    loadLibrary().then(async (records) => {
      const restoredDocs: ReaderDocument[] = [];
      const restoredOpened: Record<string, number> = {};
      let engineDown = '';
      for (const record of records) {
        try {
          const file = new File([record.bytes], record.fileName, { type: record.type });
          const parsed = await parseDocument(file);
          restoredDocs.push({ ...parsed, id: record.id, name: record.name, favorite: record.favorite, folder: record.folder, bookmarks: record.bookmarks, lastPage: Math.min(Math.max(1, record.lastPage), parsed.pageCount) });
          if (record.openedAt) restoredOpened[record.id] = record.openedAt;
          storedMeta.current.set(record.id, JSON.stringify(metaOf(record, record.order)));
        } catch (reason) {
          // The PDF part of PipReader didn't load (a bad connection): the stored copy stays as it is, never called
          // locked or offered for removal, and opens after a reload.
          if (reason instanceof EngineLoadError) { engineDown = reason.message; continue; }
          // Can't reopen without the user (password-protected): keep the stored copy and its state.
          heldRecords.current.push({ ...metaOf(record, record.order), fileName: record.fileName, size: record.bytes.byteLength });
        }
      }
      if (cancelled) return;
      setLocked([...heldRecords.current]);
      setOpened((now) => ({ ...restoredOpened, ...now }));
      if (engineDown) setError(engineDown);
      else if (heldRecords.current.length) setError(`Kept on this device but locked: ${heldRecords.current.map((r) => r.name).join(', ')}. Open it again with its password to resume where you left off.`);
      setDocuments((current) => [...restoredDocs, ...current.filter((doc) => !restoredDocs.some((r) => r.id === doc.id))]);
    }).catch(() => { if (!cancelled) warnStorage(); }).finally(() => { if (!cancelled) setRestored(true); });
    return () => { cancelled = true; };
  }, [warnStorage]);
  useEffect(() => {
    if (!restored) return;
    const ids = new Set(documents.map((doc) => doc.id));
    // Deletes always run, even after a storage failure, so a removed file never comes back.
    for (const id of Array.from(storedMeta.current.keys())) {
      if (!ids.has(id)) { storedMeta.current.delete(id); enqueue(() => deleteDocument(id)).catch(warnStorage); }
    }
    documents.forEach((doc, order) => {
      const meta = metaOf({ ...doc, openedAt: opened[doc.id] }, order);
      const json = JSON.stringify(meta);
      const previous = storedMeta.current.get(doc.id);
      if (previous === json) return;
      storedMeta.current.set(doc.id, json);
      if (previous !== undefined) { enqueue(() => saveMeta(meta)).catch(warnStorage); return; }
      if (!doc.file || storageBroken.current) { storedMeta.current.delete(doc.id); return; }
      const file = doc.file;
      enqueue(async () => {
        const bytes = await file.arrayBuffer();
        // Removed while its bytes were being read: don't write it back.
        if (!storedMeta.current.has(doc.id)) return;
        await saveDocument({ ...meta, fileName: file.name, type: file.type, bytes });
        if (!storedMeta.current.has(doc.id)) await deleteDocument(doc.id);
      }).catch(() => { storedMeta.current.delete(doc.id); warnStorage(); });
    });
  }, [documents, opened, restored, warnStorage]);

  // Files Ghost Chat hands over ("Open in PipReader"): taken only from the Ghost Chat page holding this frame, and opened
  // once the library is back, so a file already in it opens with its drawings instead of being added twice.
  const [handed, setHanded] = useState<File[]>([]);
  useEffect(() => {
    const host = ghostChatHost();
    if (!host) return;
    const onMessage = (event: MessageEvent) => {
      const file = fileFromGhostChat(event, host, window.parent);
      if (file) setHanded((files) => [...files, file]);
    };
    window.addEventListener('message', onMessage);
    sayReady(host);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  useEffect(() => {
    if (!restored || !handed.length) return;
    setHanded([]);
    setShowIntro(false); // the file, not the welcome (it shows another time)
    void openHanded(handed);
  // Only when a file arrives or the library is back.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, handed]);
  async function openHanded(files: File[]) {
    const fresh: File[] = [];
    for (const file of files) {
      const id = await documentIdOf(file);
      if (documents.some((doc) => doc.id === id)) openDocument(id);
      else fresh.push(file);
    }
    if (fresh.length) await importFiles(fresh);
  }

  const active = documents.find((document) => document.id === activeId);
  // The open PDF's text is read after its first page shows; this redraws as it comes in. lib/pdf-text.ts loads only
  // when a PDF opens, so the app's first download doesn't grow.
  const [, setTextRead] = useState(0);
  useEffect(() => {
    if (active?.textPagesRead !== undefined) import('./lib/pdf-text').then(({ readText }) => readText(active, () => setTextRead((n) => n + 1))).catch(() => { /* closed while reading */ });
  }, [active]);
  // Per-document reading memory: switching files resumes the last page and restores bookmarks.
  const pageMemory = useRef<Record<string, number>>({});
  useEffect(() => { if (activeId) pageMemory.current[activeId] = page; }, [activeId, page]);
  useKeepAwake(settings.keepAwake && Boolean(active));
  useEffect(() => {
    if (!active || !settings.resumeLastPage) return;
    const remembered = pageMemory.current[active.id] ?? active.lastPage ?? sessionGet<number>(`pipreader.pos.${active.id}`, 1);
    if (remembered > 1 && page === 1) setPage(Math.min(remembered, active.pageCount));
  // Only when the active document changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);
  // A Markdown page is a picture of its text (markdown-pages.ts): read aloud reads the text kept with that page.
  const readableText = active?.kind === 'pdf' ? pageText || textOfPage(active.text, page) : active?.text ?? '';
  const matches = matchingSnippets(active?.text ?? readableText, query);
  const drawingKey = active ? `${active.id}:${page}` : '';
  const strokes = drawings[drawingKey] ?? [];
  const [layersByPage, setLayersByPage] = useState(loadAllLayers);
  const layers = layersByPage[drawingKey] ?? defaultLayers();
  const layersNow = useRef(layersByPage); // for Add photo, which finishes after its picture is saved
  layersNow.current = layersByPage;
  function updateLayers(next: Layers) { if (drawingKey) setLayersByPage(savePageLayers(drawingKey, next)); }
  function deleteLayer(id: string) { // asked first in the Layers panel (DrawingTools), never the browser's own box
    const photo = layers.layers.find((x) => x.id === id)?.photo;
    const next = removeLayer(layers, id, strokes);
    updateLayers(next.layers);
    updateStrokes(next.strokes);
    if (photo && next.layers !== layers) void deletePhoto(photo.id); // its picture goes from the device too
  }
  // Add photo (Procreate-style): the picture, made small, is kept on the device first; only then is its layer added.
  async function addPhoto(file: File): Promise<string> {
    const key = drawingKey;
    if (!key) return '';
    let made: Awaited<ReturnType<typeof preparePhoto>>;
    try { made = await preparePhoto(file); } catch { return PHOTO_UNREADABLE; }
    const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `p${Date.now()}${Math.random().toString(36).slice(2)}`;
    try { await savePhoto(id, made.blob); } catch { return PHOTO_FULL; }
    setLayersByPage(savePageLayers(key, addPhotoLayer(layersNow.current[key] ?? defaultLayers(), { id, width: made.width, height: made.height }, file.name)));
    return '';
  }
  const changePageText = useCallback((text: string) => setPageText(text), []);
  function updateStrokes(next: Stroke[]) {
    if (!drawingKey) return;
    setDrawings(savePageDrawings(drawingKey, next));
    setRedoStack([]);
  }
  function undoDrawing() { // a whole paste goes back in one step (storage.ts)
    if (!strokes.length || !drawingKey) return;
    const n = lastRun(strokes);
    setRedoStack((current) => [...current, ...strokes.slice(-n).reverse()]);
    setDrawings(savePageDrawings(drawingKey, strokes.slice(0, -n)));
  }
  function redoDrawing() {
    if (!redoStack.length || !drawingKey) return;
    const n = lastRun(redoStack);
    setDrawings(savePageDrawings(drawingKey, [...strokes, ...redoStack.slice(-n).reverse()]));
    setRedoStack((current) => current.slice(0, -n));
  }
  // The keyboard's undo and redo call the newest functions (this page, its strokes), never ones from an earlier render.
  const undoRef = useRef(undoDrawing); undoRef.current = undoDrawing;
  const redoRef = useRef(redoDrawing); redoRef.current = redoDrawing;
  useEffect(() => { setRedoStack([]); }, [drawingKey]); // what was taken back belongs to its own page: never redone on another

  const pageCount = active?.kind === 'pdf' ? active.pageCount : 1;
  const goToPage = useCallback((value: number) => {
    if (!Number.isFinite(value)) return;
    const next = Math.max(1, Math.min(pageCount, Math.round(value)));
    setPage(next); setSelected('');
    if (activeId) setDocuments((current) => current.map((doc) => doc.id === activeId && doc.lastPage !== next ? { ...doc, lastPage: next } : doc));
  }, [pageCount, activeId]);
  // The last fit on this screen: Zoom out stops there when it is under 60% (zoomOut in src/lib/fit.ts).
  const [fitFloor, setFitFloor] = useState(0);
  const fitZoom = useCallback((value: number, fitted?: boolean) => { setZoom(clampZoom(value)); if (fitted) setFitFloor(clampZoom(value)); }, []);
  // A turned or resized screen: that fit was for the old width, so back to 60% until the next fit (W or opening a file).
  useEffect(() => { let width = window.innerWidth; const onResize = () => { if (window.innerWidth !== width) { width = window.innerWidth; setFitFloor(0); } }; window.addEventListener('resize', onResize); return () => window.removeEventListener('resize', onResize); }, []);
  // Full screen (the owner, 29 Nov 2026: "hide tabs to make full screen on PDFs"): the bars and the library hide, only the
  // document is left, refitted to the bigger space; the browser's own full screen too, where it allows it. Escape leaves.
  const [fullScreen, setFullScreen] = useState(false);
  const toggleFullScreen = useCallback((on?: boolean) => {
    setFullScreen((was) => {
      const next = on ?? !was;
      try {
        if (next && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
        if (!next && document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
      } catch { /* not allowed here (an app's web view): the bars still hide */ }
      return next;
    });
    setFitToken((t) => t + 1);
  }, []);
  useEffect(() => {
    const left = () => { if (!document.fullscreenElement) setFullScreen((on) => { if (on) setFitToken((t) => t + 1); return false; }); };
    document.addEventListener('fullscreenchange', left);
    return () => document.removeEventListener('fullscreenchange', left);
  }, []);
  useEffect(() => { setPageInput(String(page)); }, [page]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { if (fullScreen) toggleFullScreen(false); setPanel(''); setSettingsOpen(false); setSearchOpen(false); setLibraryOpen(false); setOutlineOpen(false); setSheet(''); return; }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && active) { event.preventDefault(); setSearchOpen(true); return; }
      const edit = undoRedoKey(event);
      if (edit && active?.kind === 'pdf' && drawOpen && settings.editTools) { event.preventDefault(); (edit === 'undo' ? undoRef : redoRef).current(); return; }
      if (event.ctrlKey || event.metaKey || event.altKey || !active) return;
      if (event.key === '/') { event.preventDefault(); setSearchOpen(true); }
      else if (active.kind !== 'pdf') return;
      else if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); goToPage(page + 1); }
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); goToPage(page - 1); }
      else if (event.key === 'Home') { event.preventDefault(); goToPage(1); }
      else if (event.key === 'End') { event.preventDefault(); goToPage(active.pageCount); }
      else if (event.key === '+' || event.key === '=') setZoom((z) => Math.min(2, z + 0.2));
      else if (event.key === '-') setZoom((z) => zoomOut(z, fitFloor));
      else if (event.key.toLowerCase() === 'r') setRotation((r) => (r + 90) % 360);
      else if (event.key.toLowerCase() === 'w') setFitToken((t) => t + 1);
      else if (event.key.toLowerCase() === 'f') toggleFullScreen();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, page, goToPage, fullScreen, toggleFullScreen, fitFloor, drawOpen, settings.editTools]);

  async function importFiles(files: FileList | File[]) {
    setError(''); setLoading(true); setPanel('');
    try {
      const { imported: parsedDocs, errors } = await importEach(Array.from(files), (file) => parseDocument(file, pdfPassword || undefined));
      // A held (password-protected) stored copy opened again: resume its saved state, no second copy.
      const imported = parsedDocs.map((doc) => {
        const held = doc.file ? matchHeld(heldRecords.current, doc.file.name, doc.file.size) : undefined;
        if (!held) return doc;
        heldRecords.current = heldRecords.current.filter((r) => r !== held);
        setLocked([...heldRecords.current]);
        storedMeta.current.set(held.id, '');
        return { ...doc, id: held.id, name: held.name, favorite: held.favorite, folder: held.folder, bookmarks: held.bookmarks, lastPage: Math.min(Math.max(1, held.lastPage), doc.pageCount) };
      });
      if (imported.length) {
        imported.forEach((doc) => sessionSet(`pipreader.pos.${doc.id}`, 1));
        setDocuments((current) => [...current, ...imported]);
        setActiveId(imported[0].id); resetReader(); setLibraryOpen(false);
        if (askAfterImport) { setAiOpen(true); setAskAfterImport(false); }
      }
      if (errors.length) setError(imported.length ? `Opened ${imported.length}, skipped ${errors.length}. ${errors.join(' ')}` : errors.join(' '));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The file could not be opened.'); }
    finally { setLoading(false); if (inputRef.current) inputRef.current.value = ''; }
  }
  async function importFromUrl() {
    if (!sharedUrl.trim()) return;
    setError(''); setLoading(true); setPanel('');
    try {
      const doc = await fetchDocumentFromUrl(sharedUrl, pdfPassword || undefined);
      setDocuments((current) => [...current, doc]);
      sessionSet(`pipreader.pos.${doc.id}`, 1);
      setActiveId(doc.id); resetReader(); setLibraryOpen(false); setSharedUrl('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to open that link.'); }
    finally { setLoading(false); }
  }
  function toggleFavorite(id: string) {
    setDocuments((current) => current.map((d) => d.id === id ? { ...d, favorite: !d.favorite } : d));
  }
  function toggleBookmark() {
    if (!active) return;
    setDocuments((current) => current.map((d) => {
      if (d.id !== active.id) return d;
      const list = d.bookmarks ?? [];
      return { ...d, bookmarks: list.includes(page) ? list.filter((p) => p !== page) : [...list, page].sort((a, b) => a - b) };
    }));
  }
  function renameDocument(id: string) {
    const target = documents.find((d) => d.id === id);
    if (!target) return;
    const next = window.prompt('Rename document:', target.name)?.trim();
    if (next) setDocuments((current) => current.map((d) => d.id === id ? { ...d, name: next } : d));
  }
  function duplicateDocument(id: string) {
    const target = documents.find((d) => d.id === id);
    if (!target) return;
    const copy: ReaderDocument = { ...target, instanceId: crypto.randomUUID(), id: `${target.id}-copy-${Date.now()}`, name: `${target.name} (Copy)`, bookmarks: [] };
    setDocuments((current) => [...current, copy]);
  }
  function resetReader() { setPage(1); setZoom(1); setFitFloor(0); if (settings.fitOnOpen) setFitToken((t) => t + 1); setQuery(''); setPageText(''); setSelected(''); setSearchOpen(false); setAiAnswer(''); setRotation(0); setHitQuery(''); setOutlineOpen(false); setReadFrom(null); }
  function openDocument(id: string) {
    const next = documents.find((document) => document.id === id);
    if (!next) return;
    setActiveId(id); resetReader(); setPage(settings.resumeLastPage ? next.lastPage ?? 1 : 1); setLibraryOpen(false);
  }
  function closeDocument(id: string) {
    const remaining = documents.filter((document) => document.id !== id);
    setDocuments(remaining);
    if (activeId === id) { setActiveId(remaining[0]?.id ?? ''); resetReader(); setPage(settings.resumeLastPage ? remaining[0]?.lastPage ?? 1 : 1); }
  }
  // Delete (the owner, 30 Nov 2026: "Add a delete files"): asks first, then the file goes from the library and everything
  // kept of it on this device goes too (lib/file-actions.ts). From the reader, back to the home screen.
  function deleteFile(id: string, goHome = false) {
    const target = documents.find((document) => document.id === id);
    if (!target || !window.confirm(`Delete ${target.name} from this device? Its drawings, layers and photos go too.`)) return;
    if (goHome) { setDocuments((current) => current.filter((document) => document.id !== id)); setActiveId(''); resetReader(); setSheet(''); }
    else closeDocument(id);
    forget(target);
  }
  function forget(doc: { id: string; instanceId?: string }) {
    void forgetDocument(doc, {
      deleteCopy: (id) => enqueue(() => deleteDocument(id)),
      loadDrawings, saveDrawings: (all) => localSet(DRAWINGS_STORAGE_KEY, all),
      loadLayers: loadAllLayers, saveLayers: (all) => localSet(LAYERS_STORAGE_KEY, all),
      deletePhoto,
      forgetSession: (keys) => keys.forEach((key) => { try { sessionStorage.removeItem(key); } catch { /* storage off */ } }),
    }).catch(warnStorage).finally(() => { setDrawings(loadDrawings()); setLayersByPage(loadAllLayers()); });
  }
  // Share (phones, mostly): shown only where the device can share the file; closing the share sheet says nothing.
  async function share(file: File) {
    if (await shareFile(file) === 'failed') setError('This device couldn’t share the file. Use Save a copy instead.');
  }
  function changeZoom(value: number) { setZoom(clampZoom(value)); }
  // Reading → "Tap the edges to turn pages": a tap on the left or right quarter of the reading area (not while drawing,
  // selecting text, or on a button) goes back or forward.
  function onPageTap(event: React.MouseEvent<HTMLDivElement>) {
    if (!settings.tapEdges || tool !== 'select' || viewMode === 'continuous' || window.getSelection()?.toString()) return;
    if ((event.target as HTMLElement).closest('button, a, input, .outline-panel, .hit-banner, .selection-bar, .thumbnail-strip')) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / (box.width || 1);
    const step = viewMode === 'two-page' ? 2 : 1;
    if (x < 0.25) goToPage(page - step);
    else if (x > 0.75) goToPage(page + step);
  }
  function onReaderWheel(event: React.WheelEvent) {
    if (active && settings.pinchZoom && (event.ctrlKey || event.metaKey)) { event.preventDefault(); changeZoom(zoom + (event.deltaY < 0 ? 0.1 : -0.1)); }
  }

  function onFileDrop(event: React.DragEvent) {
    event.preventDefault();
    if (event.dataTransfer.files.length && !loading) void importFiles(event.dataTransfer.files);
  }

  if (showIntro) return <div className={`app-shell theme-${theme} tone-${settings.pageTone}${fullScreen && active ? ' is-fullscreen' : ''}${active ? ' is-reading' : ''}`}><section className="intro-screen" aria-labelledby="intro-title"><div className="intro-inner"><p className="intro-mark">PIP<span>READER</span></p><div className="intro-art"><span className="intro-lines" aria-hidden="true" /><Mascot reading /></div><h1 id="intro-title">Welcome to PIPReader!</h1><p>Your helpful PDF sidekick. Just ask, and I'll find answers within your documents, with precise citations to the source page.</p><p className="intro-pen"><PenLine size={16} />Draw and paint on any page with S Pen on a Galaxy or Apple Pencil on an iPad.</p><button className="get-started" onClick={finishIntro} autoFocus>Get Started</button><small>Let's begin your reading journey.</small></div></section><InstallPrompt /></div>;
  return <div className={`app-shell theme-${theme} tone-${settings.pageTone}${fullScreen && active ? ' is-fullscreen' : ''}${active ? ' is-reading' : ''}${libraryHidden ? ' library-folded' : ''}`} onWheel={onReaderWheel} onDragOver={(event) => event.preventDefault()} onDrop={onFileDrop}>
    <input ref={inputRef} className="visually-hidden" type="file" accept={accept} multiple onChange={(event) => event.target.files && void importFiles(event.target.files)} />
    <header className="topbar">
      <button className="brand" onClick={() => { if (activeId) { setActiveId(''); resetReader(); } else setPanel('import'); }} aria-label="Pip Reader home"><Mascot compact /><span>PIP<span>READER</span></span></button>
      <span className="private-label"><ShieldCheck size={16} />YOUR FILES STAY LOCAL</span>
      <button className="icon-button library-toggle" aria-label="Library" aria-expanded={libraryShown} onClick={toggleLibrary}><Menu size={22} /></button>
      <button className={`icon-button search-toggle ${searchOpen ? 'active' : ''}`} aria-label="Search document" disabled={!active} onClick={() => setSearchOpen(!searchOpen)}><Search size={22} /></button>
      <button className="button aqua top-open" onClick={() => setPanel('import')} disabled={loading}>{loading ? 'Opening…' : 'Open PDF'}<ArrowRight size={18} /></button>
    </header>

    {fullScreen && active && <div className="fullscreen-bar" role="toolbar" aria-label="Full screen">
      {active.kind === 'pdf' && <><button className="icon-button" disabled={page <= 1} onClick={() => goToPage(page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button><span className="page-badge">P. {page}</span><button className="icon-button" disabled={page >= pageCount} onClick={() => goToPage(page + 1)} aria-label="Next page"><ChevronRight size={18} /></button></>}
      <button className="button quiet" onClick={() => toggleFullScreen(false)}>Exit full screen</button>
    </div>}
    <div className={`workspace${libraryHidden ? ' library-hidden' : ''}`}>
      {libraryOpen && <button className="scrim" aria-label="Close library" onClick={() => setLibraryOpen(false)} />}
      <aside className={`library ${libraryOpen ? 'is-open' : ''}`} aria-label="Document library">
        {/* Like Claude's chat list: Home first (back to the home screen: open, upload, continue reading). */}
        {/* Its own ☰ at the top right, like Claude's (the owner, 30 Nov 2026: "put three lines here that you can hide it and
            the drawing or view space widens"): folds the library away (closes the drawer on a phone). */}
        <div className="library-top"><button className="library-home" onClick={() => { setActiveId(''); resetReader(); setLibraryOpen(false); }}><House size={18} />Home</button><button className="icon-button library-hide" onClick={toggleLibrary} aria-label="Hide library" title="Hide library"><Menu size={22} /></button></div>
        <div className="library-divider" aria-hidden="true"><i /><Mascot compact /><i /></div>
        <div className="library-heading"><span><small>LIBRARY</small><strong>Recent Documents</strong></span><span className="count">{documents.length}</span></div>
        <div className="library-filters" style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          <input aria-label="Filter recent files" placeholder="Search recent…" value={libraryFilter} onChange={(e) => setLibraryFilter(e.target.value)} style={{ flex: 1, minHeight: 36, padding: '4px 8px', borderRadius: 8, border: '1px solid var(--border)' }} />
          <button type="button" className="button quiet library-filter" aria-label="Show favorite documents only" title="Show favorites only" onClick={() => setFavoritesOnly(!favoritesOnly)} aria-pressed={favoritesOnly}>{favoritesOnly ? '★' : '☆'}</button>
        </div>
        {documents.length === 0 ? <div className="library-empty" role="status"><FileText size={25} /><p>Your PDFs and documents will appear here.</p></div> : <><ul className="file-list">{documents.filter((d) => (!favoritesOnly || d.favorite) && d.name.toLowerCase().includes(libraryFilter.trim().toLowerCase())).map((document) => <li key={document.id} className={document.id === activeId ? 'active' : ''}>
          <button className="file-open" onClick={() => openDocument(document.id)}><b className="file-badge" aria-hidden="true">{document.kind === 'pdf' ? 'PDF' : document.kind.slice(0, 4).toUpperCase()}</b><span>{document.name}<small>{document.kind === 'pdf' ? `Page count: ${document.pageCount}` : 'Text document'}{document.id === activeId ? ' · Open now' : ` · Last page ${document.lastPage ?? 1}${opened[document.id] ? ` · opened ${timeAgo(opened[document.id])}` : ''}`}</small></span></button>
          <button className="icon-button" onClick={() => toggleFavorite(document.id)} aria-label={`Favorite ${document.name}`}>{document.favorite ? '★' : '☆'}</button>
          <button className="icon-button" onClick={() => renameDocument(document.id)} aria-label={`Rename ${document.name}`} title="Rename">✎</button>
          <button className="icon-button" onClick={() => duplicateDocument(document.id)} aria-label={`Duplicate ${document.name}`} title="Duplicate">⧉</button>
          <button className="icon-button" onClick={() => document.file && saveCopy(document.file)} disabled={!document.file} aria-label={`Save a copy of ${document.name}`} title="Save a copy"><FileDown size={16} /></button>
          <button className="icon-button delete-file" onClick={() => deleteFile(document.id)} aria-label={`Delete ${document.name}`} title="Delete"><Trash2 size={16} /></button>
        </li>)}</ul>{!documents.some((d) => (!favoritesOnly || d.favorite) && d.name.toLowerCase().includes(libraryFilter.trim().toLowerCase())) && <p className="library-no-results" role="status">{favoritesOnly ? 'No favorite documents match this filter.' : 'No documents match your search.'}</p>}</>}
        {locked.length > 0 && <ul className="file-list locked-list" aria-label="Locked documents kept on this device">{locked.map((record) => <li key={record.id}>
          <span className="file-locked"><b className="file-badge" aria-hidden="true">PDF</b><span>{record.name}<small>Locked · open it again with its password to resume</small></span></span>
          <button className="icon-button close-file" onClick={() => removeLocked(record.id)} aria-label={`Remove ${record.name} from this device`} title="Remove from this device"><X size={15} /></button>
        </li>)}</ul>}
        <button className="add-more" onClick={() => { setLibraryOpen(false); inputRef.current?.click(); }} disabled={loading}><span><Plus size={20} />Add More</span><ArrowDownToLine size={23} /></button>
        <div className="library-tools"><button className="button quiet" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</button><LofiButton />{settings.editTools && <button className="button quiet" onClick={() => setDesignerOpen(true)}>Design page</button>}</div>
        <button className="privacy-link settings-link" onClick={() => { setSettingsOpen(true); setLibraryOpen(false); }}><SettingsIcon size={17} />Settings<ArrowRight size={16} /></button>
        <button className="privacy-link" onClick={() => setPanel('privacy')}><ShieldCheck size={17} />Privacy, plainly explained<ArrowRight size={16} /></button>
      </aside>

      <main className="reader-area">
        {error && <div className="error-banner" role="alert"><span>{error}</span><button className="icon-button" onClick={() => setError('')} aria-label="Dismiss error"><X size={18} /></button></div>}
        {!active ? <section className="welcome">
          <div className="mascot-hero home-cat"><Mascot /></div>
          <div className="welcome-copy"><p className="welcome-eyebrow visually-hidden">Meet Pip, your reading buddy</p><h1>Ask your PDF anything.</h1><button type="button" className="pen-badge" onClick={() => setPanel('privacy')}><PenLine size={15} />Tuned for S Pen and Apple Pencil</button></div>
          <button className={`upload-card ${dragging ? 'is-dragging' : ''}`} onClick={() => inputRef.current?.click()} onDragEnter={() => setDragging(true)} onDragLeave={() => setDragging(false)} onDrop={() => setDragging(false)} disabled={loading} aria-label="Upload a PDF or document"><i className="corner corner-tl" aria-hidden="true" /><i className="corner corner-br" aria-hidden="true" /><ArrowUpFromLine size={40} aria-hidden="true" /><strong>{loading ? 'Opening…' : 'Upload'}</strong><span>{loading ? 'Reading your file in this tab' : 'Tap or Drag to Upload PDF.'}</span></button>
          <p className="citation-note">Every answer points to its source page so you can check it. (Contracts, papers, manuals...)</p>
          <div className="welcome-actions"><button className="other-formats" onClick={() => setPanel('import')}>More formats: MD, TXT, DOCX, CSV, XLSX, links</button><button className="other-formats" onClick={() => { setAskAfterImport(true); inputRef.current?.click(); }} disabled={loading}><MessageSquareText size={16} />Open & ask Pip</button></div>
          {documents.length ? <ContinueReading documents={documents.map((doc) => (opened[doc.id] ? { ...doc, openedAt: opened[doc.id] } : doc))} onOpen={openDocument} /> : <section className="recent-reads" aria-label="Recent Reads"><h2>Recent Reads</h2><p>Nothing opened yet. Files you open are kept on this device and appear here.</p></section>}
        </section> : <>
          {/* The owner's mockups (30 Nov 2026): one charcoal bar. Phones: ✕, "PIPReader | name", More; then the page pill
              and Ask Pip. Desktop: all in one row. The rest of the tools fold into the dock, Pages, Draw and More. */}
          <div className="document-toolbar reader-bar"><div className="reader-bar-title"><button className="icon-button reader-menu" onClick={toggleLibrary} aria-label="Library" aria-expanded={libraryShown}><Menu size={22} /></button><strong className="reader-name" title={active.name}><span className="reader-brand">PIPReader</span><span className="reader-sep" aria-hidden="true">|</span><span className="reader-doc">{active.name}</span></strong><button className="icon-button reader-more" onClick={() => setSheet(sheet === 'more' ? '' : 'more')} aria-expanded={sheet === 'more'} aria-label="More reader actions"><Ellipsis size={20} /></button></div><div className="reader-bar-nav"><span className="page-nav"><button className="icon-button page-nav-btn" disabled={page <= 1} onClick={() => goToPage(page - 1)} aria-label="Previous page (reader bar)"><ChevronLeft size={18} /></button><span className="page-badge" aria-label={`Page ${page}`}>P. {page}</span><button className="icon-button page-nav-btn" disabled={page >= pageCount} onClick={() => goToPage(page + 1)} aria-label="Next page (reader bar)"><ChevronRight size={18} /></button></span><button className="button ask-pip" onClick={() => setAiOpen(!aiOpen)} aria-pressed={aiOpen}><MessageSquareText size={17} />{aiOpen ? 'Close Pip' : 'Ask Pip'}</button><Mascot compact excited={Boolean(selected)} zoom={zoom} reading /></div><div className={`document-actions ${sheet === 'more' ? 'is-open' : ''}`} onClick={(event) => { if ((event.target as HTMLElement).closest('button')) setSheet(''); }}><button className="button quiet desktop-only" onClick={() => { setReadOpen(!readOpen); setReadFrom(null); }} aria-pressed={readOpen}><Volume2 size={17} />{readOpen ? 'Stop reading' : 'Read aloud'}</button><button className="button quiet" onClick={toggleBookmark}>{active.bookmarks?.includes(page) ? '★ Bookmarked' : '☆ Bookmark'}</button><button className="button quiet" onClick={() => window.print()}>Print</button><button className="button quiet" onClick={() => setPanel('export')}><Download size={17} />Save notes</button><button className="button quiet file-action" onClick={() => active.file && saveCopy(active.file)} disabled={!active.file} title="Save a copy"><FileDown size={17} /><span className="action-label">Save a copy</span></button>{active.file && canShareFile(active.file) && <button className="button quiet file-action" onClick={() => active.file && void share(active.file)} title="Share file"><Share2 size={17} /><span className="action-label">Share file</span></button>}<button className="button quiet" onClick={() => toggleFullScreen(true)} title="Full screen (F)">Full screen</button><button className="button quiet" onClick={() => setSettingsOpen(true)}><SettingsIcon size={17} />Settings</button><button className="button quiet file-action delete-file" onClick={() => deleteFile(active.id, true)} title="Delete file"><Trash2 size={17} /><span className="action-label">Delete file</span></button></div></div>
          {searchOpen && <div className="search-panel"><label className="search-field"><Search size={19} /><span className="visually-hidden">Search document text</span><input autoFocus value={query} onChange={(event) => { setQuery(event.target.value); setSelected(''); }} placeholder="Search this document…" /><button className="icon-button" aria-label="Close search" onClick={() => { setSearchOpen(false); setQuery(''); }}><X size={18} /></button></label><span>{query ? `${matches.length}${matches.length === 30 ? '+' : ''} matching passages` : 'Type to show only matching text'}</span></div>}
          <div className={`page-toolbar ${sheet === 'pages' ? 'is-open' : ''}`}>{active.kind === 'pdf' ? <div className="page-controls"><button className="icon-button" disabled={page <= 1} onClick={() => goToPage(page - 1)} aria-label="Previous page"><ChevronLeft size={19} /></button><form className="page-jump" onSubmit={(event) => { event.preventDefault(); goToPage(Number(pageInput)); }}><label><span className="visually-hidden">Page number</span><input inputMode="numeric" value={pageInput} onChange={(event) => setPageInput(event.target.value.replace(/\D/g, ''))} onBlur={() => goToPage(Number(pageInput) || page)} /></label><span>/ {active.pageCount}</span></form><button className="icon-button" disabled={page >= active.pageCount} onClick={() => goToPage(page + 1)} aria-label="Next page"><ChevronRight size={19} /></button><button className={`icon-button ${outlineOpen ? 'is-on' : ''}`} aria-pressed={outlineOpen} onClick={() => setOutlineOpen(!outlineOpen)} aria-label="Contents" title="Contents"><ListTree size={18} /></button><button className="icon-button" onClick={() => setRotation((rotation + 90) % 360)} aria-label="Rotate page" title="Rotate (R)"><RotateCw size={18} /></button><button className="icon-button" onClick={() => setFitToken(fitToken + 1)} aria-label="Fit to width" title="Fit width (W)"><MoveHorizontal size={18} /></button><button className="button quiet" type="button" onClick={() => setShowThumbnails(!showThumbnails)} aria-pressed={showThumbnails}>Thumbnails</button><button className="button quiet" type="button" onClick={() => setViewMode(viewMode === 'single' ? 'continuous' : viewMode === 'continuous' ? 'two-page' : 'single')}>View: {viewMode}</button>{settings.editTools && <button className="button quiet desktop-only" type="button" onClick={toggleDraw} aria-pressed={drawOpen}><PenLine size={16} />Draw</button>}</div> : <span>EXTRACTED TEXT</span>}{settings.pinchZoom && <span className="zoom-hint">Ctrl + scroll to zoom</span>}<div className="zoom-controls"><button className="icon-button" disabled={zoom <= zoomOutFloor(fitFloor)} onClick={() => changeZoom(zoomOut(zoom, fitFloor))} aria-label="Zoom out"><Minus size={17} /></button><span>{Math.round(zoom * 100)}%</span><button className="icon-button" disabled={zoom >= 2} onClick={() => changeZoom(zoom + 0.2)} aria-label="Zoom in"><Plus size={17} /></button></div></div>
          {active.kind === 'pdf' && drawOpen && settings.editTools && <><DrawingToolbar tool={tool} color={color} size={size} opacity={opacity} canUndo={strokes.length > 0} canRedo={redoStack.length > 0} hasStrokes={strokes.length > 0} onTool={(next) => { setTool(next); setSelected(''); }} onColor={setColor} onSize={setSize} onOpacity={setOpacity} onUndo={undoDrawing} onRedo={redoDrawing} onClear={() => updateStrokes([])} layers={settings.layers ? layers : undefined} onLayers={updateLayers} onDeleteLayer={deleteLayer} onAddPhoto={addPhoto} /><div className="export-actions"><ExportMarkedPage document={active} page={page} rotation={rotation} strokes={strokes} layers={layers} /></div></>}
          {query ? <section className="filtered-text" aria-live="polite"><h2>Matching page text</h2>{active.kind === 'pdf' && !isPicture(active.file) && <Suspense fallback={null}><ScanNote text={active.text} /></Suspense>}{matches.length ? matches.map((snippet, index) => <button key={index} className={selected === snippet ? 'text-passage selected' : 'text-passage'} onClick={() => { setPage(matchingPage(active.text, query, index)); setSelected(snippet); if (active.kind === 'pdf') { setHitQuery(query); setQuery(''); } }}>{active.kind === 'pdf' ? `Page ${matchingPage(active.text, query, index)} · ` : ''}{snippet}</button>) : <div className="no-matches"><Search size={26} />{readingNote(active) ? <strong>{readingNote(active)}</strong> : <><strong>No “{query}” in this document</strong><p>Try another word or close search to read the document.</p></>}</div>}</section> : active.kind === 'pdf' ? <div className="pdf-layout" onClick={onPageTap}>{outlineOpen && active.pdf && <OutlinePanel pdf={active.pdf} current={page} onPage={(next) => { goToPage(next); if (window.innerWidth < 760) setOutlineOpen(false); }} onClose={() => setOutlineOpen(false)} />}{hitQuery && <div className="hit-banner" role="status"><Search size={16} />Showing “{hitQuery}” on the page<button className="button quiet" onClick={() => setHitQuery('')}>Clear</button>
</div>}<PdfViewer document={active} page={page} zoom={zoom} rotation={rotation} query={hitQuery} fitToken={fitToken} onFitZoom={fitZoom} onText={changePageText} selected={selected} onSelect={setSelected} onReadFrom={(at, text, offset) => { setReadFrom((r) => ({ page: at, text, at: offset, n: (r?.n ?? 0) + 1 })); setReadOpen(true); }} tool={tool} color={color} size={size} opacity={opacity} strokes={strokes} onStrokes={updateStrokes} layers={layers} onLayers={updateLayers} viewMode={viewMode} showThumbnails={showThumbnails} onPageSelect={goToPage} settings={drawingSettings} onUndo={undoDrawing} />
</div> : <article className="text-reader" style={{ fontSize: `${zoom}em` }}>{(active.text || 'No readable text found.').split(/\n{2,}/).map((snippet, index) => <button key={index} className={selected === snippet ? 'text-passage selected' : 'text-passage'} onClick={() => setSelected(selected === snippet ? '' : snippet)}>{snippet}</button>)}</article>}
          {/* Phones: the reader's tools, at the bottom like the owner's design system (Pages, Search, Draw, Listen). */}
          <nav className="reader-dock" aria-label="Reader tools">
            <button type="button" aria-pressed={sheet === 'pages'} onClick={() => setSheet(sheet === 'pages' ? '' : 'pages')}><BookOpen size={20} /><span>Pages</span></button>
            <button type="button" aria-pressed={searchOpen} onClick={() => { setSearchOpen(!searchOpen); setQuery(''); }}><Search size={20} /><span>Search</span></button>
            {active.kind === 'pdf' && settings.editTools && <button type="button" aria-pressed={drawOpen} onClick={toggleDraw}><PenLine size={20} /><span>Draw</span></button>}
            <button type="button" aria-pressed={readOpen} aria-label="Read aloud" onClick={() => { setReadOpen(!readOpen); setReadFrom(null); }}><Volume2 size={20} /><span>Listen</span></button>
          </nav>
          {selected && <div className="highlight-toast" role="status">Pip found it! This passage is highlighted.</div>}
        </>}
      </main>
    </div>

    <InstallPrompt />
    {panel === 'import' && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPanel(''); }}><section className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title"><button className="icon-button modal-close" onClick={() => setPanel('')} aria-label="Close import dialog" autoFocus><X size={20} /></button><Mascot compact /><h2 id="import-title">Bring Pip a document</h2><p>Your files are read privately in this tab. Nothing is uploaded.</p><div className="format-list"><span>PDF</span><span>TXT</span><span>MD</span><span>DOCX</span><span>CSV</span><span>XLSX</span></div><label style={{ display: 'block', width: '100%', marginBottom: 8, textAlign: 'left', fontSize: 14 }}>Optional PDF password<input type="password" value={pdfPassword} onChange={(e) => setPdfPassword(e.target.value)} placeholder="Only if password-protected" style={{ width: '100%', minHeight: 40, marginTop: 4, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)' }} /></label><button className="button aqua choose-files" onClick={() => inputRef.current?.click()}><FolderOpen size={18} />Choose files</button><form onSubmit={(e) => { e.preventDefault(); void importFromUrl(); }} style={{ display: 'flex', gap: 6, width: '100%', marginTop: 10 }}><input type="url" value={sharedUrl} onChange={(e) => setSharedUrl(e.target.value)} placeholder="Or paste a direct https:// PDF link" aria-label="Shared document link" style={{ flex: 1, minHeight: 40, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)' }} /><button type="submit" className="button quiet" disabled={loading || !sharedUrl.trim()}>Open link</button></form><small>Maximum {maxFileLabel()} per file · No sign-up</small></section></div>}
    {panel === 'privacy' && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPanel(''); }}><section className="privacy-dialog" role="dialog" aria-modal="true" aria-labelledby="privacy-title"><button className="icon-button modal-close" onClick={() => setPanel('')} aria-label="Close privacy notice" autoFocus><X size={20} /></button><ShieldCheck size={35} /><h2 id="privacy-title">Privacy, plainly.</h2><h3>Your documents</h3><p>PDF, TXT, Markdown, DOCX, CSV and XLSX files are parsed in your browser. They are not sent to our server or saved in an account. So your library is still here after a refresh, each opened file and its reading state (name, favourite, folder, bookmarks, last page) are kept in this browser's own storage (IndexedDB) on this device. Deleting a document deletes its stored copy, its drawings, its layers and their photos from this device.</p><h3>Notes and downloads</h3><p>Notes exist only while the export dialog is open. A TXT or PDF file downloads only when you press its Download button. Save a copy downloads the file you opened, and Share hands it to the app you pick on your device; neither sends it to our server. A Picture you add to a page stays on this device with your drawings. The focus music is made live on your device, with nothing downloaded. There are no ads, ad timers or ad gates.</p><h3>Document AI</h3><p>AI is optional and sends only selected text or relevant document excerpts, with the file name, its page count and the page you are on, to the server when you press an AI action. The server forwards those excerpts to the configured OpenRouter model. No OpenRouter key is included in the browser app. Do not ask AI about confidential documents unless you accept this processing.</p><h3>Install as an app (PWA)</h3><p>PipReader is a Progressive Web App. On Chrome, Edge or Android: tap the browser's install icon or the "Install" prompt in the app. On iPhone/iPad Safari: tap Share → "Add to Home Screen". Once installed, the reader opens full-screen and works offline for files already loaded in the tab. AI features always need an internet connection.</p><h3 id="pens">Made for drawing</h3><p>PipReader is made by a developer who draws on a Galaxy S26 Ultra and an iPad, so it is tuned for S Pen and Apple Pencil: pressure, tilt, hover (a ring shows where the pen will draw), the side-button eraser and palm rejection, with brushes of its own. S Pen and Galaxy are trademarks of Samsung Electronics. Apple Pencil and iPad are trademarks of Apple Inc. PipReader is not made or endorsed by Samsung or Apple.</p><h3>Ask AI</h3><p>Ask AI works with a Ghost Chat account at ghostchat.tech/reader: only the parts of a document Pip needs, its file name and page count are sent, and only after you agree. Ghost Chat’s <a href="https://ghostchat.tech/docs#terms" target="_blank" rel="noopener">Terms</a> and <a href="https://ghostchat.tech/docs#privacy" target="_blank" rel="noopener">Privacy</a> apply to it.</p></section></div>}
    {settingsOpen && <SettingsPanel settings={settings} onChange={changeSettings} theme={theme} onTheme={setTheme} onClose={() => setSettingsOpen(false)} />}
    {designerOpen && <PageDesigner onClose={() => setDesignerOpen(false)} />}
    {readOpen && active && <ReadAloudBar key={`read-${active.id}`} document={active} page={page} onPage={goToPage} onClose={() => { setReadOpen(false); setReadFrom(null); }} followPages={settings.followPages} showSentence={settings.showSentence} start={readFrom} />}
    {aiOpen && active && <AskDocumentPanel key={`ask-${active.id}`} document={active} page={page} selected={selected} onClose={() => setAiOpen(false)} onPage={(next) => { setPage(next); setQuery(''); setSelected(''); }} onAnswer={setAiAnswer} />}
    {panel === 'export' && active && <ExportDialog document={active} page={page} initialNotes={aiAnswer} onClose={() => setPanel('')} />}
  </div>;
}
