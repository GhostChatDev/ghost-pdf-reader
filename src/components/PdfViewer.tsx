import { useEffect, useRef, useState } from 'react';
import type { ReaderDocument } from '../lib/documents';

export default function PdfViewer({ document, page, zoom, query }: {
  document: ReaderDocument; page: number; zoom: number; query: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  const [rendering, setRendering] = useState(true);
  const [pageText, setPageText] = useState('');

  useEffect(() => {
    let active = true;
    let task: { cancel: () => void; promise: Promise<void> } | undefined;
    async function render() {
      if (!document.pdf || !canvasRef.current) return;
      setRendering(true); setError('');
      try {
        const pdfPage = await document.pdf.getPage(page);
        const content = await pdfPage.getTextContent();
        if (!active) return;
        setPageText(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
        const viewport = pdfPage.getViewport({ scale: zoom });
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
      } finally {
        if (active) setRendering(false);
      }
    }
    render();
    return () => { active = false; task?.cancel(); };
  }, [document, page, zoom]);

  const hasMatch = query && pageText.toLowerCase().includes(query.toLowerCase());
  return <div className="pdf-stage">
    {rendering && <div className="loading-note" role="status">Drawing page {page}…</div>}
    {error ? <div className="inline-error" role="alert">{error}</div> : <canvas ref={canvasRef} aria-label={`${document.name}, page ${page}`} />}
    <details className="page-transcript">
      <summary>Extracted page text {hasMatch ? '· search match' : ''}</summary>
      <p>{pageText || 'No selectable text was found on this page. Scanned pages are not supported yet.'}</p>
    </details>
  </div>;
}
