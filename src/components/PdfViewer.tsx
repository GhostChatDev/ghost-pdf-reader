import { useEffect, useRef, useState } from 'react';
import type { ReaderDocument } from '../lib/documents';

export function PdfViewer({ document, page, zoom }: { document: ReaderDocument; page: number; zoom: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    const container = host.current;
    if (!container || !document.pdf) return;
    setError('');
    document.pdf.getPage(page).then((pdfPage) => {
      if (cancelled) return;
      const viewport = pdfPage.getViewport({ scale: 1 });
      const scale = Math.min(780, Math.max(280, container.clientWidth - 48)) / viewport.width * zoom;
      const view = pdfPage.getViewport({ scale });
      const canvas = window.document.createElement('canvas');
      const ratio = window.devicePixelRatio || 1;
      canvas.width = view.width * ratio; canvas.height = view.height * ratio;
      canvas.style.width = `${view.width}px`; canvas.style.height = `${view.height}px`;
      canvas.setAttribute('aria-label', `Page ${page} of ${document.name}`);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser could not display this PDF page.');
      context.scale(ratio, ratio);
      return pdfPage.render({ canvasContext: context, viewport: view }).promise.then(() => {
        if (!cancelled) container.replaceChildren(canvas);
      });
    }).catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'This page could not be displayed.'); });
    return () => { cancelled = true; };
  }, [document, page, zoom]);
  return <div className="pdf-page" ref={host}>{error && <p className="error-message">{error}</p>}</div>;
}
