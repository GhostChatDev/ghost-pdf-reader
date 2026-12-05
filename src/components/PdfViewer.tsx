import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fitZoomFor, isPicture } from '../lib/fit';
import { usePinchZoom } from './usePinchZoom';
import type { Layers } from '../lib/layers';
import type { ReaderDocument } from '../lib/documents';
import type { TextContent, TextItem as PdfTextItem } from 'pdfjs-dist/types/src/display/api';
import { DrawingLayer, type DrawingSettings } from './DrawingTools';
import { textLayerStyle } from '../lib/pdf-layout';
import { textOfPage } from '../lib/search';
export const ScanNote = lazy(() => import('./ScanNote'));
import type { DrawingTool, Stroke } from './DrawingTools';

type TextItem = { text: string; left: number; top: number; width: number; height: number; fontSize: number };
export type ViewMode = 'single' | 'continuous' | 'two-page';
type PageProps = {
  document: ReaderDocument; page: number; zoom: number; rotation: number; query: string;
  onText: (text: string) => void; selected: string; onSelect: (text: string) => void;
  onReadFrom?: (page: number, text: string, at: number) => void; // "Read from here": `at` = letters before it on the page
  tool: DrawingTool; color: string; size: number; opacity: number;
  strokes: Stroke[]; onStrokes: (strokes: Stroke[]) => void; layers?: Layers; onLayers?: (layers: Layers) => void;
  overlay?: React.ReactNode; onFitZoom?: (zoom: number, fitted?: boolean) => void; fitToken?: number;
  whole?: boolean; // one page on screen: the whole reading area is its canvas (two fingers anywhere zoom it)
  settings?: DrawingSettings & { pinchZoom?: boolean }; onUndo?: () => void; // Settings (lib/settings.ts)
};
type Props = Omit<PageProps, 'overlay' | 'onFitZoom' | 'fitToken' | 'whole'> & {
  fitToken: number; onFitZoom: (zoom: number, fitted?: boolean) => void;
  viewMode?: ViewMode; showThumbnails?: boolean; onPageSelect?: (page: number) => void;
  overlay?: React.ReactNode;
};

// Which fit each document already had: kept outside the page, so a page drawn again (the continuous view lets far pages
// go and draws them again) never fits again and snaps the zoom back (review, 30 Nov 2026).
const fittedTokens = new Map<string, number>();

// Renders one PDF page: canvas + text layer + drawing layer.
function PdfPage({ document, page, zoom, rotation, query, onText, selected, onSelect, onReadFrom, tool, color, size, opacity, strokes, onStrokes, layers, onLayers, overlay, onFitZoom, fitToken, whole = false, settings, onUndo }: PageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<TextItem[]>([]);
  const [size_, setSize] = useState({ width: 0, height: 0, pageWidth: 0, pageHeight: 0 }); // on screen, and at 100% (page units)
  const [error, setError] = useState('');
  // The drawing in progress on this page's one canvas: a new page, zoom or turn cancels it and waits for it to stop
  // before drawing again (turning pages faster than they draw showed "Cannot use the same canvas...").
  const drawing = useRef<{ cancel: () => void; promise: Promise<unknown> } | null>(null);
  const drawnZoom = useRef(0); // the zoom last drawn at: a zoom that arrives while a page is still drawing waits until zooming settles, then draws once (a single step, like Fit, draws at once)

  useEffect(() => {
    if (!document.pdf) return;
    let alive = true;
    setError('');
    // Sharp at every zoom: drawn with as many pixels as the screen shows (src/lib/render-scale.ts, loaded with the first page).
    void Promise.all([document.pdf.getPage(page), import('../lib/render-scale')]).then(async ([pdfPage, { drawPage }]) => {
      if (drawnZoom.current && drawnZoom.current !== zoom && drawing.current) await new Promise((settled) => setTimeout(settled, 150));
      if (!alive) return;
      const before = drawing.current;
      if (before) { before.cancel(); await before.promise.catch(() => {}); }
      const drawn = alive && canvasRef.current && drawPage(pdfPage, canvasRef.current, zoom, rotation);
      if (!drawn) return;
      const { task, scale1 } = drawn;
      drawing.current = task;
      try { await task.promise; } finally { if (drawing.current === task) drawing.current = null; }
      if (!alive) return;
      drawnZoom.current = zoom;
      setSize(drawn.size);
      const text = await pdfPage.getTextContent() as TextContent;
      const next = text.items.filter((item): item is PdfTextItem => 'str' in item).map((item) => {
        const tx = scale1.transform;
        const x = tx[4]; const y = tx[5];
        const h = Math.hypot(tx[2], tx[3]);
        return { text: item.str, left: x, top: scale1.height - y, width: item.width, height: h, fontSize: h };
      });
      if (alive) { setItems(next); onText(next.map((item) => item.text).join(' ')); }
    }).catch((reason) => {
      if (!alive || (reason as { name?: string })?.name === 'RenderingCancelledException') return; // left behind on purpose
      setError(reason instanceof Error ? reason.message : 'Unable to render this PDF page.');
    });
    return () => { alive = false; drawing.current?.cancel(); };
  }, [document, page, zoom, rotation]);
  // A page that leaves the screen lets go of its sharp pixels at once: iOS Safari keeps them until memory is cleaned
  // up and draws new pages blank past its total canvas limit (tests/render-scale.test.mjs).
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => { if (canvas) { canvas.width = 0; canvas.height = 0; } };
  }, []);

  // Fitted to the screen it's on (src/lib/fit.ts): when a file opens and when Fit is pressed. Waits for the first draw,
  // which gives the page's size: a file opened at 100% never got fitted before (a 2000 px picture on a phone).
  const fitNow = () => {
    if (!onFitZoom || !size_.width || !wrapRef.current) return;
    const area = { width: Math.max(160, wrapRef.current.clientWidth - 32), height: Math.max(200, window.innerHeight - 120) };
    onFitZoom(fitZoomFor({ width: size_.width / zoom, height: size_.height / zoom }, area, isPicture(document.file)), true);
  };
  useEffect(() => {
    const key = document.instanceId || document.id;
    if (!onFitZoom || !fitToken || fittedTokens.get(key) === fitToken || !size_.width || !wrapRef.current) return;
    fittedTokens.set(key, fitToken);
    fitNow();
  }, [fitToken, size_.width, size_.height]);
  // Pinch, trackpad pinch: Procreate-style zoom of the page and its drawing (usePinchZoom); a quick pinch in fits.
  usePinchZoom(stageRef, canvasRef, { zoom, size: size_, onZoom: (z) => onFitZoom?.(z), onFit: fitNow, whole, pinchZoom: settings?.pinchZoom, twoFingerMove: settings?.twoFingerMove, drawing: tool !== 'select' });

  // The selection made on this page, and where on it it starts (letters before it, spaces left out: see sentenceAt).
  const [picked, setPicked] = useState<{ text: string; at: number } | null>(null);
  function selectedText() {
    const chosen = window.getSelection();
    const value = chosen?.toString().trim() || '';
    if (!value) return;
    const layer = stageRef.current?.querySelector('.pdf-text');
    const range = chosen!.rangeCount ? chosen!.getRangeAt(0) : null;
    let at = -1;
    if (layer && range && layer.contains(range.startContainer)) { const before = new Range(); before.setStart(layer, 0); before.setEnd(range.startContainer, range.startOffset); at = before.toString().replace(/\s+/g, '').length; }
    setPicked({ text: value, at });
    // The words line by line, and Cmd/Ctrl+C copies the same (copy-text.ts, loaded the first time text is selected).
    void import('../lib/copy-text').then((m) => { m.watchCopy(); onSelect(m.selectedPageText() || value); }, () => onSelect(value));
  }
  function copy() { if (selected) void navigator.clipboard?.writeText(selected); }
  async function share() {
    if (!selected) return;
    if (navigator.share) { try { await navigator.share({ title: document.name, text: selected }); return; } catch { /* cancelled */ } }
    copy();
  }
  function snippet(text: string) {
    if (!query.trim()) return text;
    const index = text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
    if (index < 0) return text;
    return <>{text.slice(0, index)}<mark>{text.slice(index, index + query.length)}</mark>{text.slice(index + query.length)}</>;
  }

  return (
    <div className="pdf-page-wrap" ref={wrapRef} style={{ position: 'relative' }}>
      {error && <div className="reader-status" role="alert">{error}</div>}
      {/* Only with text selected: the page pill in the reader bar already says which page this is. */}
      {selected && <div className="page-toolbar selection-bar">
        <span>Page {page}</span>
        <button className="button quiet" onClick={copy}>Copy selection</button>
        <button className="button quiet" onClick={() => void share()}>Share selection</button>
        {onReadFrom && (whole || picked?.text === selected) && <button className="button quiet" onClick={() => onReadFrom(page, selected, picked?.text === selected ? picked.at : -1)}>Read from here</button>}
      </div>}
      <div ref={stageRef} className={`pdf-stage ${tool === 'select' ? 'selecting' : ''}`} onMouseUp={selectedText} onPointerUp={(event) => { if (event.pointerType === 'touch') selectedText(); }} style={{ width: size_.width || '100%', height: size_.height || 400 }}>
        <canvas ref={canvasRef} aria-label={`Page ${page} of ${document.name}`} />
        <div className="pdf-text" style={textLayerStyle(size_.width, size_.height, zoom)}>
          {items.map((item, index) => <span key={index} style={{ position: 'absolute', left: item.left, top: item.top - item.height, fontSize: item.fontSize, lineHeight: 1 }}>{snippet(item.text)}</span>)}
        </div>
        <DrawingLayer width={size_.width} height={size_.height} pageWidth={size_.pageWidth} pageHeight={size_.pageHeight} tool={tool} color={color} size={size} opacity={opacity} strokes={strokes} layers={layers} onChange={onStrokes} onLayers={onLayers} settings={settings} onUndo={onUndo} />
        {overlay}
      </div>
      {/* A scanned page (a picture with no text) still shows; the reader is told why search and read aloud skip it. */}
      {!isPicture(document.file) && !textOfPage(document.text, page) && <Suspense fallback={null}><ScanNote text={document.text} page={page} /></Suspense>}
    </div>
  );
}

// Continuous view: a page is drawn only while it's within about a screen and a half of what you see, and let go when
// you scroll far away (4 GB phones: a 300-page book drew all 300 pages at once). Its place keeps its last height, so
// the scroll never jumps.
// Thumbnails (inline: the width a thumbnail takes) sit side by side and watch the screen itself. With keep, the children
// stay (a thumbnail keeps its button, so Tab reaches every page) and are told through Near whether to draw.
const Near = createContext(true);
function NearScreen({ estimate, zoom, scroller, inline, keep, children }: { estimate: number; zoom: number; scroller?: React.RefObject<HTMLDivElement | null>; inline?: number; keep?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const measured = useRef<{ height: number; width: number; zoom: number } | null>(null); // its size when last drawn, and at what zoom
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    // Measured in the reader's own scroll box (the margin only counts there), from the newest report.
    const watch = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry.isIntersecting && el.offsetHeight) measured.current = { height: el.offsetHeight, width: el.offsetWidth, zoom };
      setNear(entry.isIntersecting);
    }, { root: scroller?.current ?? null, rootMargin: '150% 0px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [scroller, zoom]);
  // Hidden, it keeps the room it took, scaled to the zoom now; never drawn yet, the room a page takes at this zoom.
  const room = measured.current ? Math.round(measured.current.height * (zoom / measured.current.zoom)) : estimate;
  const box: React.CSSProperties | undefined = inline ? { display: 'inline-flex', verticalAlign: 'top' } : undefined;
  if (keep) return <div ref={ref} style={box}><Near.Provider value={near}>{children}</Near.Provider></div>;
  return <div ref={ref} style={near ? box : { ...box, minHeight: room, minWidth: inline && (measured.current?.width ?? inline) }}>{near ? children : null}</div>;
}

// The page thumbnails: each is drawn only near the screen and let go when far away (a 300-page book drew all 300 at once).
// A waiting thumbnail takes the size of the first one drawn (an A4 page's until then), so wide pages don't make it jump.
function ThumbnailStrip({ document, page, onSelect }: { document: ReaderDocument; page: number; onSelect: (page: number) => void }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onDrawn = useCallback((width: number, height: number) => setSize((now) => now ?? { width, height }), []);
  return (
    <nav className="thumbnail-strip" aria-label="Page thumbnails">
      {Array.from({ length: document.pageCount }, (_, i) => i + 1).map((p) => (
        <NearScreen key={p} estimate={163} zoom={1} inline={145} keep>
          <PdfThumbnail document={document} page={p} active={page === p} size={size} onDrawn={onDrawn} onSelect={() => onSelect(p)} />
        </NearScreen>
      ))}
    </nav>
  );
}

// Small canvas thumbnail for one page.
function PdfThumbnail({ document, page, active, size, onDrawn, onSelect }: { document: ReaderDocument; page: number; active: boolean; size?: { width: number; height: number } | null; onDrawn?: (width: number, height: number) => void; onSelect: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const near = useContext(Near);
  useEffect(() => {
    if (!document.pdf || !near) return;
    let alive = true;
    void document.pdf.getPage(page).then(async (pdfPage) => {
      if (!alive || !ref.current) return;
      const viewport = pdfPage.getViewport({ scale: 0.18 });
      const canvas = ref.current;
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      onDrawn?.(canvas.width, canvas.height);
      const ctx = canvas.getContext('2d');
      if (ctx) await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
    });
    return () => { alive = false; };
  }, [document, page, near, onDrawn]);
  return (
    <button className={`thumbnail-btn ${active ? 'active' : ''}`} onClick={onSelect} aria-label={`Go to page ${page}`} aria-current={active ? 'page' : undefined}>
      {near ? <canvas ref={ref} aria-hidden="true" /> : <span aria-hidden="true" style={{ display: 'inline-block', ...(size ?? { width: 108, height: 152 }) }} />}
      <span className="thumbnail-label">P. {page}</span>
    </button>
  );
}

export default function PdfViewer(props: Props) {
  const { document, page, viewMode = 'single', showThumbnails = false, onPageSelect, fitToken, onFitZoom, ...pageProps } = props;
  const continuousRef = useRef<HTMLDivElement>(null);

  if (!document.pdf) return <div className="text-document"><h2>{document.name}</h2><pre>{document.text}</pre></div>;

  const goTo = (p: number) => onPageSelect?.(p);

  // Continuous scroll: render all pages stacked; clicking thumbnail scrolls to that page.
  if (viewMode === 'continuous') {
    return (
      <div className={`viewer-body ${showThumbnails ? 'with-thumbnails' : ''}`}>
        {showThumbnails && <ThumbnailStrip document={document} page={page} onSelect={(p) => { goTo(p); globalThis.document?.getElementById?.(`pdf-page-${p}`)?.scrollIntoView({ behavior: 'smooth' }); continuousRef.current?.querySelector(`[data-page="${p}"]`)?.scrollIntoView({ behavior: 'smooth' }); }} />}
        <div className="continuous-scroll" ref={continuousRef} style={{ overflowY: 'auto', maxHeight: '80vh' }}>
          {Array.from({ length: document.pageCount }, (_, i) => i + 1).map((p) => (
            <div key={p} data-page={p} id={`pdf-page-${p}`}>
              <NearScreen estimate={Math.round(842 * pageProps.zoom) + 32} zoom={pageProps.zoom} scroller={continuousRef}>
                <PdfPage {...pageProps} document={document} page={p} fitToken={p === 1 ? fitToken : 0} onFitZoom={onFitZoom} />
              </NearScreen>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Two-page spread: both pages are fully interactive PdfPage instances.
  if (viewMode === 'two-page') {
    const secondPage = Math.min(document.pageCount, page + 1);
    return (
      <div className={`viewer-body ${showThumbnails ? 'with-thumbnails' : ''}`}>
        {showThumbnails && <ThumbnailStrip document={document} page={page} onSelect={goTo} />}
        <div className="two-page-spread" style={{ display: 'flex', gap: 16, overflowX: 'auto' }}>
          <PdfPage {...pageProps} document={document} page={page} fitToken={fitToken} onFitZoom={onFitZoom} overlay={props.overlay} />
          {secondPage !== page && (
            <PdfPage {...pageProps} document={document} page={secondPage} fitToken={0} onFitZoom={onFitZoom} />
          )}
        </div>
      </div>
    );
  }

  // Single page (default).
  return (
    <div className={`viewer-body ${showThumbnails ? 'with-thumbnails' : ''}`}>
      {showThumbnails && <ThumbnailStrip document={document} page={page} onSelect={goTo} />}
      <PdfPage {...pageProps} document={document} page={page} fitToken={fitToken} onFitZoom={onFitZoom} overlay={props.overlay} whole />
    </div>
  );
}
