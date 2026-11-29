p='src/App.tsx'; s=open(p).read()
def rep(a,b):
    global s
    assert s.count(a)==1, a
    s=s.replace(a,b)
rep("import { DRAWINGS_STORAGE_KEY, loadDrawings, savePageDrawings, sessionGet, sessionSet } from './lib/storage';",
"import { DRAWINGS_STORAGE_KEY, loadDrawings, savePageDrawings, sessionGet, sessionSet } from './lib/storage';\nimport { deleteDocument, loadLibrary, saveDocument, saveMeta, STORAGE_PROBLEM } from './lib/libraryStore';\nimport type { StoredMeta } from './lib/libraryStore';")
rep("""  const active = documents.find((document) => document.id === activeId);
""","""  // On-device library (IndexedDB): restore on start, then keep every change in sync.
  const [restored, setRestored] = useState(false);
  const storedMeta = useRef<Map<string, string>>(new Map());
  const storageWarned = useRef(false);
  const storageBroken = useRef(false);
  const warnStorage = useCallback(() => {
    storageBroken.current = true;
    if (storageWarned.current) return;
    storageWarned.current = true;
    setError(STORAGE_PROBLEM);
  }, []);
  useEffect(() => {
    let cancelled = false;
    loadLibrary().then(async (records) => {
      const restoredDocs: ReaderDocument[] = [];
      for (const record of records) {
        try {
          const file = new File([record.bytes], record.fileName, { type: record.type });
          const parsed = await parseDocument(file);
          restoredDocs.push({ ...parsed, id: record.id, name: record.name, favorite: record.favorite, folder: record.folder, bookmarks: record.bookmarks, lastPage: Math.min(Math.max(1, record.lastPage), parsed.pageCount) });
        } catch { /* unreadable stored copy: left in storage, not shown */ }
        storedMeta.current.set(record.id, JSON.stringify(metaOf(record, record.order)));
      }
      if (cancelled) return;
      setDocuments((current) => [...restoredDocs, ...current.filter((doc) => !restoredDocs.some((r) => r.id === doc.id))]);
    }).catch(() => { if (!cancelled) warnStorage(); }).finally(() => { if (!cancelled) setRestored(true); });
    return () => { cancelled = true; };
  }, [warnStorage]);
  useEffect(() => {
    if (!restored || storageBroken.current) return;
    const ids = new Set(documents.map((doc) => doc.id));
    for (const id of Array.from(storedMeta.current.keys())) {
      if (!ids.has(id)) { storedMeta.current.delete(id); deleteDocument(id).catch(warnStorage); }
    }
    documents.forEach((doc, order) => {
      const meta = metaOf(doc, order);
      const json = JSON.stringify(meta);
      const previous = storedMeta.current.get(doc.id);
      if (previous === json) return;
      storedMeta.current.set(doc.id, json);
      if (previous !== undefined) { saveMeta(meta).catch(warnStorage); return; }
      if (!doc.file) return;
      const file = doc.file;
      file.arrayBuffer().then((bytes) => saveDocument({ ...meta, fileName: file.name, type: file.type, bytes })).catch(() => { storedMeta.current.delete(doc.id); warnStorage(); });
    });
  }, [documents, restored, warnStorage]);

  const active = documents.find((document) => document.id === activeId);
""")
rep("export default function App() {","""function metaOf(doc: { id: string; name: string; favorite?: boolean; folder?: string; bookmarks?: number[]; lastPage?: number }, order: number): StoredMeta {
  return { id: doc.id, name: doc.name, favorite: Boolean(doc.favorite), folder: doc.folder ?? 'General', bookmarks: doc.bookmarks ?? [], lastPage: doc.lastPage ?? 1, order };
}

export default function App() {""")
rep("They are not sent to our server, saved in an account or retained after this tab closes.","They are not sent to our server or saved in an account. So your library is still here after a refresh, each opened file and its reading state (name, favourite, folder, bookmarks, last page) are kept in this browser's own storage (IndexedDB) on this device. Closing a document in the library deletes its stored copy.")
rep("Files you open in this tab appear here.","Files you open are kept on this device and appear here.")
open(p,'w').write(s)
p='src/lib/documents.ts'; s=open(p).read()
a="kind: 'text', text, pageCount: 1"
assert s.count(a)==1
s=s.replace(a,"kind: 'text', file, text, pageCount: 1")
open(p,'w').write(s)
