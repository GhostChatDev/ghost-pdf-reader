import { useState } from 'react';
import { Download } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';
import type { Stroke } from './DrawingTools';
import { safeName } from '../lib/export';
import { rasterizePage } from '../lib/markup';
import { annotationSummary, buildAnnotatedText, buildFlattenedPdf, saveBlob } from '../lib/annotated-download';
import type { FlatPage } from '../lib/annotated-download';

// "Download": the current document with its annotations, built in this tab. Nothing is uploaded.
export default function DownloadDocument({ document, rotation, drawings }: { document: ReaderDocument; rotation: number; drawings: Record<string, Stroke[]> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const summary = annotationSummary(document.id, drawings);
      if (document.kind === 'pdf' && document.pdf) {
        const pages: FlatPage[] = [];
        for (let p = 1; p <= document.pageCount; p++) {
          const canvas = await rasterizePage(await document.pdf.getPage(p), rotation, drawings[`${document.id}:${p}`] ?? []);
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
          if (!blob) throw new Error(`Page ${p} could not be drawn.`);
          pages.push({ width: canvas.width, height: canvas.height, jpegBytes: new Uint8Array(await blob.arrayBuffer()) });
        }
        const bytes = buildFlattenedPdf(pages, summary);
        saveBlob(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), `${safeName(document.name)}-annotated.pdf`);
      } else {
        saveBlob(new Blob([buildAnnotatedText(document.name, document.text, summary)], { type: 'text/plain;charset=utf-8' }), `${safeName(document.name)}-annotated.txt`);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The download could not be made.');
    } finally { setBusy(false); }
  }
  return <>
    <button className="button quiet" type="button" onClick={() => void download()} disabled={busy} aria-label="Download this document with its annotations"><Download size={17} />{busy ? 'Preparing…' : 'Download'}</button>
    {error && <span role="alert" className="download-error">{error}</span>}
  </>;
}
