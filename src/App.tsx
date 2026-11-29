import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, ChevronLeft, ChevronRight, Download, FileText, FolderOpen, ListTree, Menu, MessageSquareText, Minus, MoveHorizontal, Plus, RotateCw, Search, ShieldCheck, X } from 'lucide-react';
import OutlinePanel from './components/OutlinePanel';
import './reader-tools.css';
import AskDocumentPanel from './components/AskDocumentPanel';
import PdfViewer from './components/PdfViewer';
import Mascot from './components/Mascot';
import ExportDialog from './components/ExportDialog';
import ExportMarkedPage from './components/ExportMarkedPage';
import PageDesigner from './components/PageDesigner';
import { DrawingToolbar } from './components/DrawingTools';
import type { DrawingTool, Stroke } from './components/DrawingTools';
import { accept, formatBytes, matchingPage, matchingSnippets, parseDocument } from './lib/documents';
import type { ReaderDocument } from './lib/documents';
import { importEach } from './lib/pdf-layout';

type Panel = 'import' | 'privacy' | 'export' | '';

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
  const [tool, setTool] = useState<DrawingTool>('select');
  const [color, setColor] = useState('#172a26');
  const [size, setSize] = useState(6);
  const [opacity, setOpacity] = useState(0.85);
  const [drawings, setDrawings] = useState<Record<string, Stroke[]>>({});
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const [designerOpen, setDesignerOpen] = useState(false);
  const [askAfterImport, setAskAfterImport] = useState(false);
  const [aiAnswer, setAiAnswer] = useState('');
  const [rotation, setRotation] = useState(0);
  const [fitToken, setFitToken] = useState(0);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [hitQuery, setHitQuery] = useState('');
  const [pageInput, setPageInput] = useState('1');
  const active = documents.find((document) => document.id === activeId);
  const readableText = active?.kind === 'pdf' ? pageText : active?.text ?? '';
  const matches = matchingSnippets(active?.text ?? readableText, query);
  const drawingKey = active ? `${active.id}:${page}` : '';
  const strokes = drawings[drawingKey] ?? [];
  const changePageText = useCallback((text: string) => setPageText(text), []);
  function updateStrokes(next: Stroke[]) { setDrawings((current) => ({ ...current, [drawingKey]: next })); setRedoStack([]); }
  function undoDrawing() { if (!strokes.length) return; const last = strokes[strokes.length - 1]; setRedoStack((current) => [...current, last]); setDrawings((current) => ({ ...current, [drawingKey]: strokes.slice(0, -1) })); }
  function redoDrawing() { if (!redoStack.length) return; const last = redoStack[redoStack.length - 1]; setDrawings((current) => ({ ...current, [drawingKey]: [...strokes, last] })); setRedoStack((current) => current.slice(0, -1)); }

  const pageCount = active?.kind === 'pdf' ? active.pageCount : 1;
  const goToPage = useCallback((value: number) => {
    if (!Number.isFinite(value)) return;
    const next = Math.max(1, Math.min(pageCount, Math.round(value)));
    setPage(next); setSelected('');
  }, [pageCount]);
  const fitZoom = useCallback((value: number) => setZoom(Math.max(0.6, Math.min(2, Math.round(value * 100) / 100))), []);
  useEffect(() => { setPageInput(String(page)); }, [page]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { setPanel(''); setSearchOpen(false); setLibraryOpen(false); setOutlineOpen(false); return; }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && active) { event.preventDefault(); setSearchOpen(true); return; }
      if (event.ctrlKey || event.metaKey || event.altKey || !active) return;
      if (event.key === '/') { event.preventDefault(); setSearchOpen(true); }
      else if (active.kind !== 'pdf') return;
      else if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); goToPage(page + 1); }
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); goToPage(page - 1); }
      else if (event.key === 'Home') { event.preventDefault(); goToPage(1); }
      else if (event.key === 'End') { event.preventDefault(); goToPage(active.pageCount); }
      else if (event.key === '+' || event.key === '=') setZoom((z) => Math.min(2, z + 0.2));
      else if (event.key === '-') setZoom((z) => Math.max(0.6, z - 0.2));
      else if (event.key.toLowerCase() === 'r') setRotation((r) => (r + 90) % 360);
      else if (event.key.toLowerCase() === 'w') setFitToken((t) => t + 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, page, goToPage]);

  async function importFiles(files: FileList | File[]) {
    setError(''); setLoading(true); setPanel('');
    try {
      const { imported, errors } = await importEach(Array.from(files), parseDocument);
      if (imported.length) {
        setDocuments((current) => [...current, ...imported]);
        setActiveId(imported[0].id); resetReader(); setLibraryOpen(false);
        if (askAfterImport) { setAiOpen(true); setAskAfterImport(false); }
      }
      if (errors.length) setError(imported.length ? `Opened ${imported.length}, skipped ${errors.length}. ${errors.join(' ')}` : errors.join(' '));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The file could not be opened.'); }
    finally { setLoading(false); if (inputRef.current) inputRef.current.value = ''; }
  }
  function resetReader() { setPage(1); setZoom(1); setQuery(''); setPageText(''); setSelected(''); setSearchOpen(false); setAiAnswer(''); setRotation(0); setHitQuery(''); setOutlineOpen(false); }
  function openDocument(id: string) { setActiveId(id); resetReader(); setLibraryOpen(false); }
  function closeDocument(id: string) {
    const remaining = documents.filter((document) => document.id !== id);
    setDocuments(remaining);
    if (activeId === id) { setActiveId(remaining[0]?.id ?? ''); resetReader(); }
  }
  function changeZoom(value: number) { setZoom(Math.max(0.6, Math.min(2, value))); }
  function onReaderWheel(event: React.WheelEvent) {
    if (active && (event.ctrlKey || event.metaKey)) { event.preventDefault(); changeZoom(zoom + (event.deltaY < 0 ? 0.1 : -0.1)); }
  }

  function onFileDrop(event: React.DragEvent) {
    event.preventDefault();
    if (event.dataTransfer.files.length && !loading) void importFiles(event.dataTransfer.files);
  }

  return <div className="app-shell" onWheel={onReaderWheel} onDragOver={(event) => event.preventDefault()} onDrop={onFileDrop}>
    <input ref={inputRef} className="visually-hidden" type="file" accept={accept} multiple onChange={(event) => event.target.files && void importFiles(event.target.files)} />
    <header className="topbar">
      <button className="brand" onClick={() => { if (activeId) { setActiveId(''); resetReader(); } else setPanel('import'); }} aria-label="Pip Reader home"><Mascot compact /><span>PIP<span>READER</span></span></button>
      <span className="private-label"><ShieldCheck size={16} />YOUR FILES STAY LOCAL</span>
      <button className="icon-button library-toggle" aria-label="Open library" onClick={() => setLibraryOpen(!libraryOpen)}><Menu size={22} /></button>
      <button className={`icon-button search-toggle ${searchOpen ? 'active' : ''}`} aria-label="Search document" disabled={!active} onClick={() => setSearchOpen(!searchOpen)}><Search size={22} /></button>
      <button className="button quiet" onClick={() => setDesignerOpen(true)}>Design page</button>
      <button className="button aqua top-open" onClick={() => setPanel('import')} disabled={loading}><Plus size={18} />Open PDF</button>
    </header>

    <div className="workspace">
      {libraryOpen && <button className="scrim" aria-label="Close library" onClick={() => setLibraryOpen(false)} />}
      <aside className={`library ${libraryOpen ? 'is-open' : ''}`} aria-label="Document library">
        <div className="library-heading"><span>YOUR READING STACK</span><span className="count">{documents.length}</span></div>
        {documents.length === 0 ? <div className="library-empty"><FileText size={25} /><p>Your PDFs and documents will appear here.</p></div> : <ul className="file-list">{documents.map((document) => <li key={document.id} className={document.id === activeId ? 'active' : ''}>
          <button className="file-open" onClick={() => openDocument(document.id)}><FileText size={18} /><span>{document.name}<small>{document.kind === 'pdf' ? `${document.pageCount} pages` : 'Text document'}</small></span></button>
          <button className="icon-button close-file" onClick={() => closeDocument(document.id)} aria-label={`Close ${document.name}`}><X size={15} /></button>
        </li>)}</ul>}
        <button className="add-more" onClick={() => setPanel('import')}><span><Plus size={20} />Add More</span><ArrowDownToLine size={23} /></button>
        <button className="privacy-link" onClick={() => setPanel('privacy')}><ShieldCheck size={17} />Privacy, plainly explained<ArrowRight size={16} /></button>
      </aside>

      <main className="reader-area">
        {error && <div className="error-banner" role="alert"><span>{error}</span><button className="icon-button" onClick={() => setError('')} aria-label="Dismiss error"><X size={18} /></button></div>}
        {!active ? <section className="welcome">
          <div className="welcome-copy"><h1>Ask your PDF <em>anything</em></h1><p>Drop in a document, ask in plain English, get an answer that points you to the page it came from.</p><ul className="welcome-points"><li>Contracts, papers, manuals, scans (scans can be viewed; text reading needs OCR, not included yet)</li><li>Every answer cites its page so you can check it</li><li>No account needed</li></ul><button className="pdf-button ask-first" onClick={() => { setAskAfterImport(true); setPanel('import'); }} disabled={loading}><MessageSquareText size={24} /><span>{loading ? 'Opening…' : 'Ask your first question'}</span><ArrowRight size={22} /></button><p className="welcome-privacy">Your file is read in this browser. Only the excerpts needed for your question are sent to the AI.</p></div>
          <div className="mascot-hero"><div className="mascot-dots" /><Mascot /><span className="mascot-spark spark-one">+</span><span className="mascot-spark spark-two">+</span></div>
          <div className="welcome-actions"><button className="other-formats" onClick={() => setPanel('import')}>TXT, DOCX, CSV & XLSX welcome too</button></div>
        </section> : <>
          <div className="document-toolbar"><div className="document-title"><Mascot compact excited={Boolean(selected)} zoom={zoom} reading /><div><strong>{active.name}</strong><span>{active.file ? formatBytes(active.file.size) : 'Extracted document'} · {active.kind.toUpperCase()}</span></div></div><div className="document-actions"><button className="button quiet" onClick={() => setAiOpen(!aiOpen)}><MessageSquareText size={17} />{aiOpen ? 'Close AI' : 'Ask document'}</button><button className="button quiet" onClick={() => setPanel('export')}><Download size={17} />Save notes</button></div></div>
          {searchOpen && <div className="search-panel"><label className="search-field"><Search size={19} /><span className="visually-hidden">Search document text</span><input autoFocus value={query} onChange={(event) => { setQuery(event.target.value); setSelected(''); }} placeholder="Search this document…" /><button className="icon-button" aria-label="Close search" onClick={() => { setSearchOpen(false); setQuery(''); }}><X size={18} /></button></label><span>{query ? `${matches.length}${matches.length === 30 ? '+' : ''} matching passages` : 'Type to show only matching text'}</span></div>}
          <div className="page-toolbar">{active.kind === 'pdf' ? <div className="page-controls"><button className="icon-button" disabled={page <= 1} onClick={() => goToPage(page - 1)} aria-label="Previous page"><ChevronLeft size={19} /></button><form className="page-jump" onSubmit={(event) => { event.preventDefault(); goToPage(Number(pageInput)); }}><label><span className="visually-hidden">Page number</span><input inputMode="numeric" value={pageInput} onChange={(event) => setPageInput(event.target.value.replace(/\D/g, ''))} onBlur={() => goToPage(Number(pageInput) || page)} /></label><span>/ {active.pageCount}</span></form><button className="icon-button" disabled={page >= active.pageCount} onClick={() => goToPage(page + 1)} aria-label="Next page"><ChevronRight size={19} /></button><button className={`icon-button ${outlineOpen ? 'is-on' : ''}`} aria-pressed={outlineOpen} onClick={() => setOutlineOpen(!outlineOpen)} aria-label="Contents" title="Contents"><ListTree size={18} /></button><button className="icon-button" onClick={() => setRotation((rotation + 90) % 360)} aria-label="Rotate page" title="Rotate (R)"><RotateCw size={18} /></button><button className="icon-button" onClick={() => setFitToken(fitToken + 1)} aria-label="Fit to width" title="Fit width (W)"><MoveHorizontal size={18} /></button></div> : <span>EXTRACTED TEXT</span>}<span className="zoom-hint">Ctrl + scroll to zoom</span><div className="zoom-controls"><button className="icon-button" disabled={zoom <= 0.6} onClick={() => changeZoom(zoom - 0.2)} aria-label="Zoom out"><Minus size={17} /></button><span>{Math.round(zoom * 100)}%</span><button className="icon-button" disabled={zoom >= 2} onClick={() => changeZoom(zoom + 0.2)} aria-label="Zoom in"><Plus size={17} /></button></div></div>
          {active.kind === 'pdf' && <><DrawingToolbar tool={tool} color={color} size={size} opacity={opacity} canUndo={strokes.length > 0} canRedo={redoStack.length > 0} hasStrokes={strokes.length > 0} onTool={(next) => { setTool(next); setSelected(''); }} onColor={setColor} onSize={setSize} onOpacity={setOpacity} onUndo={undoDrawing} onRedo={redoDrawing} onClear={() => { if (window.confirm('Clear all drawings on this page?')) updateStrokes([]); }} /><ExportMarkedPage document={active} page={page} rotation={rotation} strokes={strokes} /></>}
          {query ? <section className="filtered-text" aria-live="polite"><h2>Matching page text</h2>{matches.length ? matches.map((snippet, index) => <button key={index} className={selected === snippet ? 'text-passage selected' : 'text-passage'} onClick={() => { setPage(matchingPage(active.text, query, index)); setSelected(snippet); if (active.kind === 'pdf') { setHitQuery(query); setQuery(''); } }}>{active.kind === 'pdf' ? `Page ${matchingPage(active.text, query, index)} · ` : ''}{snippet}</button>) : <div className="no-matches"><Search size={26} /><strong>No “{query}” in this document</strong><p>Try another word or close search to read the document.</p></div>}</section> : active.kind === 'pdf' ? <div className="pdf-layout">{outlineOpen && active.pdf && <OutlinePanel pdf={active.pdf} current={page} onPage={(next) => { goToPage(next); if (window.innerWidth < 760) setOutlineOpen(false); }} onClose={() => setOutlineOpen(false)} />}{hitQuery && <div className="hit-banner" role="status"><Search size={16} />Showing “{hitQuery}” on the page<button className="button quiet" onClick={() => setHitQuery('')}>Clear</button></div>}<PdfViewer document={active} page={page} zoom={zoom} rotation={rotation} query={hitQuery} fitToken={fitToken} onFitZoom={fitZoom} onText={changePageText} selected={selected} onSelect={setSelected} tool={tool} color={color} size={size} opacity={opacity} strokes={strokes} onStrokes={updateStrokes} /></div> : <article className="text-reader" style={{ fontSize: `${zoom}em` }}>{(active.text || 'No readable text found.').split(/\n{2,}/).map((snippet, index) => <button key={index} className={selected === snippet ? 'text-passage selected' : 'text-passage'} onClick={() => setSelected(selected === snippet ? '' : snippet)}>{snippet}</button>)}</article>}
          {selected && <div className="highlight-toast" role="status">Pip found it! This passage is highlighted.</div>}
        </>}
      </main>
    </div>

    {panel === 'import' && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPanel(''); }}><section className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title"><button className="icon-button modal-close" onClick={() => setPanel('')} aria-label="Close import dialog" autoFocus><X size={20} /></button><Mascot compact /><h2 id="import-title">Bring Pip a document</h2><p>Your files are read privately in this tab. Nothing is uploaded.</p><div className="format-list"><span>PDF</span><span>TXT</span><span>DOCX</span><span>CSV</span><span>XLSX</span></div><button className="button aqua choose-files" onClick={() => inputRef.current?.click()}><FolderOpen size={18} />Choose files</button><small>Maximum 25 MB per file · No sign-up</small></section></div>}
    {panel === 'privacy' && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPanel(''); }}><section className="privacy-dialog" role="dialog" aria-modal="true" aria-labelledby="privacy-title"><button className="icon-button modal-close" onClick={() => setPanel('')} aria-label="Close privacy notice" autoFocus><X size={20} /></button><ShieldCheck size={35} /><h2 id="privacy-title">Privacy, plainly.</h2><h3>Your documents</h3><p>PDF, TXT, DOCX, CSV and XLSX files are parsed in your browser. They are not sent to our server, saved in an account or retained after this tab closes.</p><h3>Notes and downloads</h3><p>Notes exist only while the export dialog is open. A TXT or PDF file downloads only when you press its Download button. There are no ads, ad timers or ad gates.</p><h3>Document AI</h3><p>AI is optional and sends only selected text or relevant document excerpts to the server when you press an AI action. The server forwards those excerpts to the configured OpenRouter model. No OpenRouter key is included in the browser app. Do not ask AI about confidential documents unless you accept this processing.</p><h3>Before a public launch</h3><p>The operator must publish contact and retention details, configure hosting and rate limits, and assess consent requirements for any future analytics or advertising provider.</p></section></div>}
    {designerOpen && <PageDesigner onClose={() => setDesignerOpen(false)} />}
    {aiOpen && active && <AskDocumentPanel key={active.id} document={active} selected={selected} onClose={() => setAiOpen(false)} onPage={(next) => { setPage(next); setQuery(''); setSelected(''); }} onAnswer={setAiAnswer} />}
    {panel === 'export' && active && <ExportDialog document={active} page={page} initialNotes={aiAnswer} onClose={() => setPanel('')} />}
  </div>;
}
