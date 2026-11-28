import { useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, FileText, FolderOpen, Ghost, Menu, Minus, Plus, Search, Upload, X } from 'lucide-react';
import PdfViewer from './components/PdfViewer';
import { accept, formatBytes, matchingSnippets, parseDocument } from './lib/documents';
import type { ReaderDocument } from './lib/documents';

export default function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [documents, setDocuments] = useState<ReaderDocument[]>([]);
  const [activeId, setActiveId] = useState('');
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const active = documents.find((document) => document.id === activeId);
  const snippets = active ? matchingSnippets(active.text, query) : [];

  async function importFiles(files: FileList | File[]) {
    setError(''); setLoading(true);
    try {
      const imported: ReaderDocument[] = [];
      for (const file of Array.from(files)) imported.push(await parseDocument(file));
      setDocuments((current) => [...current, ...imported]);
      setActiveId(imported[0].id); setPage(1); setZoom(1); setQuery(''); setLibraryOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The file could not be opened.');
    } finally { setLoading(false); if (inputRef.current) inputRef.current.value = ''; }
  }
  function openDocument(id: string) { setActiveId(id); setPage(1); setQuery(''); setZoom(1); setLibraryOpen(false); }
  function closeDocument(id: string) {
    const remaining = documents.filter((document) => document.id !== id);
    setDocuments(remaining);
    if (activeId === id) { setActiveId(remaining[0]?.id ?? ''); setPage(1); setQuery(''); }
  }
  const drop = (event: React.DragEvent) => {
    event.preventDefault(); setDragging(false);
    if (event.dataTransfer.files.length) void importFiles(event.dataTransfer.files);
  };

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setActiveId(''); }} aria-label="Ghost Reader home">
        <span className="brand-mark"><Ghost size={23} /></span><span>GHOST<span className="brand-light">READER</span></span>
      </a>
      <span className="private-label"><span className="status-dot" />Private by design</span>
      <button className="button secondary library-toggle" onClick={() => setLibraryOpen(!libraryOpen)}><Menu size={18} />Library</button>
      <button className="button primary" onClick={() => setImportOpen(true)} disabled={loading}><Plus size={18} />Open document</button>
    </header>

    <div className="workspace">
      {libraryOpen && <button className="scrim" aria-label="Close library" onClick={() => setLibraryOpen(false)} />}
      <aside className={`library ${libraryOpen ? 'is-open' : ''}`} aria-label="Document library">
        <div className="library-heading"><span>YOUR LIBRARY</span><span className="count">{documents.length}</span></div>
        <p className="session-note">This session only. Nothing is uploaded.</p>
        {documents.length === 0 ? <div className="library-empty"><FileText size={24} /><p>Your open documents will appear here.</p></div> : <ul className="file-list">
          {documents.map((document) => <li key={document.id} className={document.id === activeId ? 'active' : ''}>
            <button className="file-open" onClick={() => openDocument(document.id)}><FileText size={18} /><span>{document.name}<small>{document.kind === 'pdf' ? `${document.pageCount} pages` : 'Text document'}</small></span></button>
            <button className="icon-button close-file" onClick={() => closeDocument(document.id)} aria-label={`Close ${document.name}`}><X size={15} /></button>
          </li>)}
        </ul>}
        <div className="privacy-card"><Ghost size={20} /><div><strong>Your files stay yours.</strong><p>Documents are read in this browser tab. Close the tab and they’re gone.</p></div></div>
      </aside>

      <main className="reader-area">
        <input ref={inputRef} className="visually-hidden" type="file" accept={accept} multiple onChange={(event) => event.target.files && void importFiles(event.target.files)} />
        {error && <div className="error-banner" role="alert"><span>{error}</span><button className="icon-button" onClick={() => setError('')} aria-label="Dismiss error"><X size={18} /></button></div>}
        {!active ? <section className="welcome" onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop}>
          <div className="eyebrow"><BookOpen size={16} />A QUIETER WAY TO READ</div>
          <h1>Your documents.<br /><span>Without the noise.</span></h1>
          <p className="intro">Open a document and make yourself at home.<br className="desktop-break" /> No accounts. No uploads. Just you and the page.</p>
          <button className={`dropzone ${dragging ? 'dragging' : ''}`} onClick={() => setImportOpen(true)} disabled={loading}>
            <span className="upload-icon">{loading ? <span className="spinner" /> : <Upload size={28} />}</span>
            <strong>{loading ? 'Opening your document…' : dragging ? 'Drop it right here' : 'Drop a document to begin'}</strong>
            <span>or <u>choose a file</u> from your device</span>
            <small>PDF · TXT · DOCX · CSV · XLSX <i /> Up to 25 MB</small>
          </button>
          <div className="welcome-foot"><span>01 / READER</span><p>Simple tools for focused reading.<br />AI document chat is coming next.</p></div>
        </section> : <>
          <div className="document-toolbar">
            <div className="document-title"><FileText size={19} /><div><strong>{active.name}</strong><span>{active.file ? formatBytes(active.file.size) : 'Office document'} · {active.kind.toUpperCase()}</span></div></div>
            <label className="search-field"><Search size={17} /><span className="visually-hidden">Search document</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search document…" />{query && <button className="icon-button" onClick={() => setQuery('')} aria-label="Clear search"><X size={15} /></button>}</label>
          </div>
          <div className="page-toolbar">
            {active.kind === 'pdf' ? <div className="page-controls"><button className="icon-button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={19} /></button><span>Page <strong>{page}</strong> of {active.pageCount}</span><button className="icon-button" disabled={page >= active.pageCount} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={19} /></button></div> : <span className="text-document-label">EXTRACTED TEXT</span>}
            <div className="zoom-controls"><button className="icon-button" disabled={zoom <= 0.6} onClick={() => setZoom(Math.max(0.6, zoom - 0.2))} aria-label="Zoom out"><Minus size={17} /></button><span>{Math.round(zoom * 100)}%</span><button className="icon-button" disabled={zoom >= 2} onClick={() => setZoom(Math.min(2, zoom + 0.2))} aria-label="Zoom in"><Plus size={17} /></button></div>
          </div>
          {query && <div className="search-results" aria-live="polite"><strong>{snippets.length ? `${snippets.length}${snippets.length === 30 ? '+' : ''} matches` : 'No matches found'}</strong>{snippets.slice(0, 4).map((snippet, index) => <p key={index}>…{snippet}…</p>)}</div>}
          {active.kind === 'pdf' ? <PdfViewer document={active} page={page} zoom={zoom} query={query} /> : <article className="text-reader"><h2>{active.name}</h2><pre>{active.text || 'This file contains no readable text.'}</pre></article>}
          <p className="reader-note"><FolderOpen size={14} />Read locally · Nothing sent to a server</p>
        </>}
      </main>
    </div>
    {importOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setImportOpen(false); }}>
      <section className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <button className="icon-button modal-close" onClick={() => setImportOpen(false)} aria-label="Close import dialog"><X size={20} /></button>
        <span className="upload-icon"><Upload size={26} /></span>
        <h2 id="import-title">Open a document</h2>
        <p>Choose one or more files from your device. They’ll be read privately in this tab.</p>
        <div className="format-list"><span>PDF</span><span>TXT</span><span>DOCX</span><span>CSV</span><span>XLSX</span></div>
        <button className="button primary choose-files" onClick={() => { inputRef.current?.click(); setImportOpen(false); }}><FolderOpen size={18} />Choose files</button>
        <small>Maximum 25 MB per file · No uploads</small>
      </section>
    </div>}
  </div>;
}
