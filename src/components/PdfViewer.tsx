import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';
import type { TextContent, TextItem as PdfTextItem } from 'pdfjs-dist/types/src/display/api';
import { DrawingLayer } from './DrawingTools';
import { textLayerStyle } from '../lib/pdf-layout';
import type { DrawingTool, Stroke } from './DrawingTools';

type TextItem = { text: string; left: number; top: number; width: number; height: number; fontSize: number };
type Props = { document: ReaderDocument; page: number; zoom: number; rotation: number; query: string; fitToken: number; onFitZoom: (zoom: number) => void; onText: (text: string) => void; selected: string; onSelect: (text: string) => void; tool: DrawingTool; color: string; size: number; opacity: number; strokes: Stroke[]; onStrokes: (strokes: Stroke[]) => void };

export default function PdfViewer({ document, page, zoom, rotation, query, fitToken, onFitZoom, onText, selected, onSelect, tool, color, size, opacity, strokes, onStrokes }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  const [rendering, setRendering] = useState(true);
  const [items, setItems] = useState<TextItem[]>([]);
  const [pageWidth, setPageWidth] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const baseWidth = useRef(0);
  const needle = query.trim().toLowerCase();

  // Fit width: measure the visible stage and the page at 100%, then report the zoom that fills it.
  useEffect(() => {
    if (!fitToken || !stageRef.current || !baseWidth.current) return;
    onFitZoom((stageRef.current.clientWidth - 24) / baseWidth.current);
  }, [fitToken, onFitZoom]);

  useEffect(() => {
    let active = true;
    let task: { cancel: () => void; promise: Promise<void> } | undefined;
    async function render() {
      if (!document.pdf || !canvasRef.current) return;
      setRendering(true); setError('');
      try {
        const pdfPage = await document.pdf.getPage(page);
        const content: TextContent = await pdfPage.getTextContent();
        if (!active) return;
        const textItems = content.items.filter((item): item is PdfTextItem => 'str' in item && Boolean(item.str.trim()));
        onText(textItems.map((item) => item.str).join(' '));
        const baseViewport = pdfPage.getViewport({ scale: 1, rotation: (pdfPage.rotate + rotation) % 360 });
        baseWidth.current = baseViewport.width;
        setItems(textItems.map((item) => {
          const transform = item.transform ?? [1, 0, 0, 1, 0, 0];
          const x = transform[4]; const y = transform[5];
          const left = baseViewport.convertToViewportRectangle([x, y, x + (item.width ?? 0), y + (item.height ?? 10)]);
          return { text: item.str, left: Math.min(left[0], left[2]), top: Math.min(left[1], left[3]) - 2, width: Math.abs(left[2] - left[0]), height: Math.abs(left[3] - left[1]) + 4, fontSize: Math.max(8, Math.hypot(transform[2], transform[3])) };
        }));
        const viewport = pdfPage.getViewport({ scale: zoom, rotation: (pdfPage.rotate + rotation) % 360 });
        setPageWidth(viewport.width); setPageHeight(viewport.height);
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Your browser could not open the PDF canvas.');
        const ratio = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        task = pdfPage.render({ canvas, canvasContext: context, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
        await task.promise;
      } catch (reason) {
        if (active && (reason as Error).name !== 'RenderingCancelledException') setError('This page could not be displayed. Try another page or reopen the file.');
      } finally { if (active) setRendering(false); }
    }
    void render();
    return () => { active = false; task?.cancel(); };
  }, [document, page, zoom, rotation, onText]);

  return <div className="pdf-stage" ref={stageRef}>
    {rendering && <div className="reader-status" role="status"><LoaderCircle className="loader" /><span>Drawing page {page}…</span></div>}
    {error && <div className="reader-status" role="alert">{error}</div>}
    <div className="pdf-page" style={{ width: pageWidth, height: pageHeight }}>
      <canvas ref={canvasRef} aria-label={`${document.name}, page ${page}`} />
      <div className={`pdf-text-layer ${tool !== 'select' ? 'drawing-mode' : ''}`} style={textLayerStyle(pageWidth, pageHeight, zoom)} aria-label="Clickable page text">
        {items.map((item, index) => <button key={`${index}-${item.text}`} className={`pdf-text-item ${selected === item.text ? 'is-highlighted' : ''} ${needle && item.text.toLowerCase().includes(needle) ? 'is-match' : ''}`} style={{ left: item.left, top: item.top, width: item.width, height: item.height, fontSize: item.fontSize }} onClick={() => onSelect(selected === item.text ? '' : item.text)} aria-label={`Highlight text: ${item.text}`} title="Click to highlight">{item.text}</button>)}
      </div>
      <DrawingLayer width={pageWidth / zoom} height={pageHeight / zoom} tool={tool} color={color} size={size} opacity={opacity} strokes={strokes} onChange={onStrokes} />
    </div>
    {!rendering && !error && items.length === 0 && <p className="scan-notice">No selectable text found. This may be a scanned page; OCR is not included yet.</p>}
  </div>;
}
