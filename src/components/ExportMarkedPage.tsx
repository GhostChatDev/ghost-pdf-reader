import { useState } from 'react';
import type { ReaderDocument } from '../lib/documents';
import type { Stroke } from './DrawingTools';
import { safeName } from '../lib/export';

// Export the currently visible page and its ink as a flattened image. The PDF
// itself is never modified and all rendering happens in the browser.
export default function ExportMarkedPage({ document, page, rotation, strokes }: {
  document: ReaderDocument; page: number; rotation: number; strokes: Stroke[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download() {
    if (!document.pdf || busy) return;
    setBusy(true); setError('');
    try {
      const pdfPage = await document.pdf.getPage(page);
      const viewport = pdfPage.getViewport({ scale: 1, rotation: (pdfPage.rotate + rotation) % 360 });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width * 2);
      canvas.height = Math.ceil(viewport.height * 2);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Unable to create an image in this browser.');
      await pdfPage.render({ canvas, canvasContext: context, viewport, transform: [2, 0, 0, 2, 0, 0] }).promise;
      context.scale(2, 2);
      context.lineCap = 'round'; context.lineJoin = 'round';
      for (const stroke of strokes) {
        context.globalAlpha = stroke.tool === 'highlighter' ? stroke.opacity * 0.42 : stroke.opacity;
        context.globalCompositeOperation = stroke.tool === 'highlighter' ? 'multiply' : 'source-over';
        context.strokeStyle = stroke.color;
        for (let i = 1; i < stroke.points.length; i++) {
          const previous = stroke.points[i - 1]; const point = stroke.points[i];
          const middleX = (previous.x + point.x) / 2; const middleY = (previous.y + point.y) / 2;
          context.lineWidth = stroke.size * (0.55 + (previous.pressure + point.pressure) / 2);
          context.beginPath(); context.moveTo(previous.x, previous.y);
          context.quadraticCurveTo(previous.x, previous.y, middleX, middleY);
          context.quadraticCurveTo(point.x, point.y, point.x, point.y); context.stroke();
        }
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('The image could not be created.');
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url; link.download = `${safeName(document.name)}-page-${page}-marked.png`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The page could not be exported.');
    } finally { setBusy(false); }
  }
  return <div><button className="button quiet" type="button" onClick={() => void download()} disabled={busy || !document.pdf}>{busy ? 'Preparing image…' : 'Export marked page PNG'}</button>{error && <p role="alert">{error}</p>}</div>;
}
