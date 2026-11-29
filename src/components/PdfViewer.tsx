import { useEffect, useRef, useState } from 'react';
import type { ReaderDocument } from '../lib/documents';
import type { TextContent, TextItem as PdfTextItem } from 'pdfjs-dist/types/src/display/api';
import { DrawingLayer } from './DrawingTools';
import { textLayerStyle } from '../lib/pdf-layout';
import type { DrawingTool, Stroke } from './DrawingTools';
import { AnnotationLayer } from './AnnotationLayer';
import { rectsFromRange, type Annotation, type Rect } from '../lib/annotations';

export type AnnProps = {
  items: Annotation[]; noteMode: boolean; openId: string; onOpen: (id: string) => void;
  onAddNote: (page: number, x: number, y: number) => void; onChangeNote: (id: string, note: string) => void;
  onRemove: (id: string) => void; onSelection: (mark: { page: number; rects: Rect[]; text: string } | null) => void;
};

type TextItem = { text: string; left: number; top: number; width: number; height: number; fontSize: number };
export type ViewMode = 'single' | 'continuous' | 'two-page';
type PageProps = {
  document: ReaderDocument; page: number; zoom: number; rotation: number; query: string;
  onText: (text: string) => void; selected: string; onSelect: (text: string) => void;
  tool: DrawingTool; color: string; size: number; opacity: number;
  strokes: Stroke[]; onStrokes: (strokes: Stroke[]) => void;
  overlay?: React.ReactNode; onFitZoom?: (zoom: number) => void; fitToken?: number; ann?: AnnProps;
};
type Props = Omit<PageProps, 'overlay' | 'onFitZoom' | 'fitToken'> & {
  fitToken: number; onFitZoom: (zoom: number) => void;
  viewMode?: ViewMode; showThumbnails?: boolean; onPageSelect?: (page: number) => void;
  overlay?: React.ReactNode;
};

// Renders one PDF page: canvas + text layer + drawing layer.
function PdfPage({ document, page, zoom, rotation, query, onText, selected, onSelect, tool, color, size, opacity, strokes, onStrokes, overlay, onFitZoom, fitToken, ann }: PageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<TextItem[]>([]);
  const [size_, setSize] = useState({ width: 0, height: 0 });
  const [error, setError] = useState('');

  useEffect(() => {
    if (!document.pdf) return;
    let alive = true;
    setError('');
    void document.pdf.getPage(page).then(async (pdfPage) => {
      if (!alive) return;
      const viewport = pdfPage.getViewport({ scale: zoom, rotation: (pdfPage.rotate + rotation) % 360 });
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) return;
      await pdfPage.render({ canvas, canvasContext: context, viewport }).promise;
      if (!alive) return;
      const scale1 = pdfPage.getViewport({ scale: 1, rotation: (pdfPage.rotate + rotation) % 360 });
      setSize({ width: viewport.width, height: viewport.height });
      const text = await pdfPage.getTextContent() as TextContent;
      const next = text.items.filter((item): item is PdfTextItem => 'str' in item).map((item) => {
        const v = scale1.transform;
        const t = (item as unknown as { transform: number[] }).transform;
        const x = v[0] * t[4] + v[2] * t[5] + v[4];
        const y = v[1] * t[4] + v[3] * t[5] + v[5];
        const h = Math.hypot(v[0] * t[2] + v[2] * t[3], v[1] * t[2] + v[3] * t[3]) || 12;
        return { text: item.str, left: x, top: y, width: item.width, height: h, fontSize: h };
      });
      if (alive) { setItems(next); onText(next.map((item) => item.text).join(' ')); }
    }).catch((reason) => {
      if (alive) setError(reason instanceof Error ? reason.message : 'Unable to render this PDF page.');
    });
    return () => { alive = false; };
  }, [document, page, zoom, rotation]);

  useEffect(() => {
    if (!onFitZoom || !fitToken || !size_.width || !wrapRef.current) return;
    const available = Math.max(260, wrapRef.current.clientWidth - 32);
    const fit = Math.min(2, available / (size_.width / zoom));
    if (Number.isFinite(fit) && fit > 0) onFitZoom(Number(fit.toFixed(2)));
  }, [fitToken]);

  function selectedText() {
    const sel = window.getSelection();
    const value = sel?.toString().trim() || '';
    if (value) onSelect(value);
    if (ann && value && sel && sel.rangeCount && stageRef.current && stageRef.current.contains(sel.anchorNode)) {
      const rects = rectsFromRange(sel.getRangeAt(0), stageRef.current.getBoundingClientRect());
      if (rects.length) ann.onSelection({ page, rects, text: value });
    }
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
      <div className="page-toolbar">
        <span>Page {page}</span>
        <button className="button quiet" disabled={!selected} onClick={copy}>Copy selection</button>
        <button className="button quiet" disabled={!selected} onClick={() => void share()}>Share selection</button>
      </div>
      <div ref={stageRef} data-pdf-page={page} className={`pdf-stage ${tool === 'select' ? 'selecting' : ''}`} onMouseUp={selectedText} onPointerUp={(event) => { if (event.pointerType === 'touch') selectedText(); }} style={{ width: size_.width || '100%', height: size_.height || 400 }}>
        <canvas ref={canvasRef} aria-label={`Page ${page} of ${document.name}`} />
        <div className="pdf-text" style={textLayerStyle(size_.width, size_.height, zoom)}>
          {items.map((item, index) => <span key={index} style={{ position: 'absolute', left: item.left, top: item.top - item.height, fontSize: item.fontSize, lineHeight: 1 }}>{snippet(item.text)}</span>)}
        </div>
        <DrawingLayer width={size_.width} height={size_.height} tool={tool} color={color} size={size} opacity={opacity} strokes={strokes} onChange={onStrokes} />
        {ann && <AnnotationLayer page={page} items={ann.items} noteMode={ann.noteMode} openId={ann.openId} onOpen={ann.onOpen} onAddNote={(x, y) => ann.onAddNote(page, x, y)} onChangeNote={ann.onChangeNote} onRemove={ann.onRemove} />}
        {overlay}
      </div>
    </div>
  );
}

// Small canvas thumbnail for one page.
function PdfThumbnail({ document, page, active, onSelect }: { document: ReaderDocument; page: number; active: boolean; onSelect: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!document.pdf) return;
    let alive = true;
    void document.pdf.getPage(page).then(async (pdfPage) => {
      if (!alive || !ref.current) return;
      const viewport = pdfPage.getViewport({ scale: 0.18 });
      const canvas = ref.current;
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
    });
    return () => { alive = false; };
  }, [document, page]);
  return (
    <button className={`thumbnail-btn ${active ? 'active' : ''}`} onClick={onSelect} aria-label={`Go to page ${page}`} aria-current={active ? 'page' : undefined}>
      <canvas ref={ref} aria-hidden="true" />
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
        {showThumbnails && (
          <nav className="thumbnail-strip" aria-label="Page thumbnails">
            {Array.from({ length: document.pageCount }, (_, i) => i + 1).map((p) => (
              <PdfThumbnail key={p} document={document} page={p} active={page === p} onSelect={() => { goTo(p); globalThis.document?.getElementById?.(`pdf-page-${p}`)?.scrollIntoView({ behavior: 'smooth' }); continuousRef.current?.querySelector(`[data-page="${p}"]`)?.scrollIntoView({ behavior: 'smooth' }); }} />
            ))}
          </nav>
        )}
        <div className="continuous-scroll" ref={continuousRef} style={{ overflowY: 'auto', maxHeight: '80vh' }}>
          {Array.from({ length: document.pageCount }, (_, i) => i + 1).map((p) => (
            <div key={p} data-page={p} id={`pdf-page-${p}`}>
              <PdfPage {...pageProps} document={document} page={p} fitToken={p === 1 ? fitToken : 0} onFitZoom={p === 1 ? onFitZoom : undefined} />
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
        {showThumbnails && (
          <nav className="thumbnail-strip" aria-label="Page thumbnails">
            {Array.from({ length: document.pageCount }, (_, i) => i + 1).map((p) => (
              <PdfThumbnail key={p} document={document} page={p} active={page === p} onSelect={() => goTo(p)} />
            ))}
          </nav>
        )}
        <div className="two-page-spread" style={{ display: 'flex', gap: 16, overflowX: 'auto' }}>
          <PdfPage {...pageProps} document={document} page={page} fitToken={fitToken} onFitZoom={onFitZoom} overlay={props.overlay} />
          {secondPage !== page && (
            <PdfPage {...pageProps} document={document} page={secondPage} fitToken={0} />
          )}
        </div>
      </div>
    );
  }

  // Single page (default).
  return (
    <div className={`viewer-body ${showThumbnails ? 'with-thumbnails' : ''}`}>
      {showThumbnails && (
        <nav className="thumbnail-strip" aria-label="Page thumbnails">
          {Array.from({ length: document.pageCount }, (_, i) => i + 1).map((p) => (
            <PdfThumbnail key={p} document={document} page={p} active={page === p} onSelect={() => goTo(p)} />
          ))}
        </nav>
      )}
      <PdfPage {...pageProps} document={document} page={page} fitToken={fitToken} onFitZoom={onFitZoom} overlay={props.overlay} />
    </div>
  );
}
