p = 'src/App.tsx'
s = open(p).read()


def rep(a, b):
    global s
    assert s.count(a) == 1, a[:70]
    s = s.replace(a, b)


rep("import type { StoredMeta } from './lib/libraryStore';",
    "import type { StoredMeta } from './lib/libraryStore';\nimport { createWriteQueue, matchHeld } from './lib/librarySync';")
rep("""  const storageBroken = useRef(false);
""", """  const storageBroken = useRef(false);
  // All storage jobs run one after another, so a slow first write can't land after a later update or delete.
  const enqueue = useRef(createWriteQueue()).current;
  // Stored copies that could not be reopened (e.g. password-protected PDFs): kept, never auto-deleted.
  const heldRecords = useRef<Array<StoredMeta & { fileName: string; size: number }>>([]);
""")
rep("""          restoredDocs.push({ ...parsed, id: record.id, name: record.name, favorite: record.favorite, folder: record.folder, bookmarks: record.bookmarks, lastPage: Math.min(Math.max(1, record.lastPage), parsed.pageCount) });
        } catch { /* unreadable stored copy: left in storage, not shown */ }
        storedMeta.current.set(record.id, JSON.stringify(metaOf(record, record.order)));
      }
      if (cancelled) return;""", """          restoredDocs.push({ ...parsed, id: record.id, name: record.name, favorite: record.favorite, folder: record.folder, bookmarks: record.bookmarks, lastPage: Math.min(Math.max(1, record.lastPage), parsed.pageCount) });
          storedMeta.current.set(record.id, JSON.stringify(metaOf(record, record.order)));
        } catch {
          // Can't reopen without the user (password-protected): keep the stored copy and its state.
          heldRecords.current.push({ ...metaOf(record, record.order), fileName: record.fileName, size: record.bytes.byteLength });
        }
      }
      if (cancelled) return;
      if (heldRecords.current.length) setError(`Kept on this device but locked: ${heldRecords.current.map((r) => r.name).join(', ')}. Open it again with its password to resume where you left off.`);""")
rep("""    if (!restored || storageBroken.current) return;
    const ids = new Set(documents.map((doc) => doc.id));
    for (const id of Array.from(storedMeta.current.keys())) {
      if (!ids.has(id)) { storedMeta.current.delete(id); deleteDocument(id).catch(warnStorage); }
    }""", """    if (!restored) return;
    const ids = new Set(documents.map((doc) => doc.id));
    // Deletes always run, even after a storage failure, so a removed file never comes back.
    for (const id of Array.from(storedMeta.current.keys())) {
      if (!ids.has(id)) { storedMeta.current.delete(id); enqueue(() => deleteDocument(id)).catch(warnStorage); }
    }""")
rep("""      if (previous !== undefined) { saveMeta(meta).catch(warnStorage); return; }
      if (!doc.file) return;
      const file = doc.file;
      file.arrayBuffer().then((bytes) => saveDocument({ ...meta, fileName: file.name, type: file.type, bytes })).catch(() => { storedMeta.current.delete(doc.id); warnStorage(); });""", """      if (previous !== undefined) { enqueue(() => saveMeta(meta)).catch(warnStorage); return; }
      if (!doc.file || storageBroken.current) { storedMeta.current.delete(doc.id); return; }
      const file = doc.file;
      enqueue(async () => {
        const bytes = await file.arrayBuffer();
        // Removed while its bytes were being read: don't write it back.
        if (!storedMeta.current.has(doc.id)) return;
        await saveDocument({ ...meta, fileName: file.name, type: file.type, bytes });
        if (!storedMeta.current.has(doc.id)) await deleteDocument(doc.id);
      }).catch(() => { storedMeta.current.delete(doc.id); warnStorage(); });""")
rep("""      const { imported, errors } = await importEach(Array.from(files), (file) => parseDocument(file, pdfPassword || undefined));""", """      const { imported: parsedDocs, errors } = await importEach(Array.from(files), (file) => parseDocument(file, pdfPassword || undefined));
      // A held (password-protected) stored copy opened again: resume its saved state, no second copy.
      const imported = parsedDocs.map((doc) => {
        const held = doc.file ? matchHeld(heldRecords.current, doc.file.name, doc.file.size) : undefined;
        if (!held) return doc;
        heldRecords.current = heldRecords.current.filter((r) => r !== held);
        storedMeta.current.set(held.id, '');
        return { ...doc, id: held.id, name: held.name, favorite: held.favorite, folder: held.folder, bookmarks: held.bookmarks, lastPage: Math.min(Math.max(1, held.lastPage), doc.pageCount) };
      });""")
open(p, 'w').write(s)
print('patched')
