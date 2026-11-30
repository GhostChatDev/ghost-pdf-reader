import { useState } from 'react';
import type { ReaderDocument } from '../lib/documents';
import type { Stroke } from './DrawingTools';
import { safeName } from '../lib/export';
import { rasterizePage } from '../lib/markup';
import { loadDrawings } from '../lib/storage';
import { loadLayers, type Layers } from '../lib/layers';

// Export every page of the PDF as a flattened copy with all annotations baked in,
// or export just the current page as a PNG. All rendering happens in the browser;
// the original PDF is never modified.
export default function ExportMarkedPage({ document, page, rotation, strokes, layers }: {
  document: ReaderDocument; page: number; rotation: number; strokes: Stroke[]; layers: Layers; // the page's layers: what's hidden isn't exported
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function downloadPng() {
    if (!document.pdf || busy) return;
    setBusy(true); setError('');
    try {
      const pdfPage = await document.pdf.getPage(page);
      const canvas = await rasterizePage(pdfPage, rotation, strokes, layers);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('The image could not be created.');
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = `${safeName(document.name)}-page-${page}-marked.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The page could not be exported.');
    } finally { setBusy(false); }
  }

  async function downloadFlattenedPdf() {
    if (!document.pdf || busy) return;
    setBusy(true); setError('');
    try {
      // Build a minimal single-file PDF containing every page as a JPEG image.
      // This produces a valid, self-contained flattened PDF without external deps.
      const allDrawings = loadDrawings<Stroke[]>();
      const pages: { width: number; height: number; jpegBytes: Uint8Array }[] = [];
      for (let p = 1; p <= document.pageCount; p++) {
        const pdfPage = await document.pdf.getPage(p);
        const key = `${document.id}:${p}`;
        const canvas = await rasterizePage(pdfPage, rotation, p === page ? strokes : allDrawings[key] ?? [], p === page ? layers : loadLayers(key));
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
        if (!blob) throw new Error(`Page ${p} could not be rasterized.`);
        pages.push({ width: canvas.width, height: canvas.height, jpegBytes: new Uint8Array(await blob.arrayBuffer()) });
      }
      const pdf = buildFlattenedPdf(pages);
      const blob = new Blob([pdf], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = `${safeName(document.name)}-flattened.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The PDF could not be exported.');
    } finally { setBusy(false); }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button className="button quiet" type="button" onClick={() => void downloadPng()} disabled={busy || !document.pdf}>
        {busy ? 'Preparing…' : 'Export current page as PNG'}
      </button>
      <button className="button quiet" type="button" onClick={() => void downloadFlattenedPdf()} disabled={busy || !document.pdf}>
        {busy ? 'Preparing…' : 'Export flattened PDF (all pages, annotations baked in)'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

// Builds a valid PDF from an array of JPEG-encoded pages.
// Each page is a single image XObject — no text layer, fully flattened.
function buildFlattenedPdf(pages: { width: number; height: number; jpegBytes: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  function push(data: Uint8Array | string) {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes);
    offset += bytes.length;
  }

  // Object numbering: 1=Catalog, 2=Pages, then for each page i (0-based):
  //   3+i*3  = Page object
  //   4+i*3  = Image XObject
  //   5+i*3  = Contents stream
  const n = pages.length;
  const offsets: number[] = [0]; // index 0 unused

  push('%PDF-1.4\n');

  // 1: Catalog
  offsets[1] = offset;
  push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);

  // 2: Pages
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  offsets[2] = offset;
  push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${n} >>\nendobj\n`);

  pages.forEach((pg, i) => {
    const pageNum = 3 + i * 3;
    const imgNum = 4 + i * 3;
    const contentNum = 5 + i * 3;

    // Page object
    offsets[pageNum] = offset;
    push(`${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pg.width} ${pg.height}] /Resources << /XObject << /Im${i} ${imgNum} 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`);

    // Image XObject (DCTDecode = JPEG passthrough)
    offsets[imgNum] = offset;
    push(`${imgNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpegBytes.length} >>\nstream\n`);
    push(pg.jpegBytes);
    push('\nendstream\nendobj\n');

    // Contents stream: draw image filling the page
    const content = `q ${pg.width} 0 0 ${pg.height} 0 0 cm /Im${i} Do Q`;
    offsets[contentNum] = offset;
    push(`${contentNum} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
  });

  const xrefOffset = offset;
  const totalObjects = 2 + n * 3;
  push(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= totalObjects; i++) {
    push(`${String(offsets[i] || 0).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  // Concatenate all chunks
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const result = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) { result.set(chunk, pos); pos += chunk.length; }
  return result;
}
