// Builds the "Download" file: the current document with its annotations, made in the browser.
// Pure functions (no DOM) so tests can check that the edits are inside the file.
import type { Stroke } from './storage';

export type FlatPage = { width: number; height: number; jpegBytes: Uint8Array };

/** One line per annotated page: notes word for word, then stroke counts per tool. */
export function annotationSummary(documentId: string, drawings: Record<string, Stroke[]>): string[] {
  const prefix = `${documentId}:`;
  return Object.entries(drawings)
    .filter(([key, strokes]) => key.startsWith(prefix) && strokes.length > 0)
    .map(([key, strokes]) => ({ page: Number(key.slice(prefix.length)), strokes }))
    .filter((item) => Number.isFinite(item.page))
    .sort((a, b) => a.page - b.page)
    .flatMap(({ page, strokes }) => {
      const counts: Record<string, number> = {};
      for (const stroke of strokes) counts[stroke.tool] = (counts[stroke.tool] ?? 0) + 1;
      const marks = Object.entries(counts).map(([tool, count]) => `${count} ${tool}${count > 1 ? 's' : ''}`).join(', ');
      const notes = strokes.filter((s) => s.tool === 'note' && s.noteText?.trim()).map((s) => `  Note: ${s.noteText!.trim()}`);
      return [`Page ${page}: ${marks}`, ...notes];
    });
}

/** Text documents: the original text followed by an Annotations section. */
export function buildAnnotatedText(name: string, text: string, summary: string[]): string {
  const section = summary.length ? summary.join('\n') : 'No annotations yet.';
  return `${text.trimEnd()}\n\n---\nAnnotations (${name}, exported from PipReader on this device)\n${section}\n`;
}

function pdfString(value: string) {
  return value.replace(/[^\x20-\x7E]/g, '?').replace(/([\\()])/g, '\\$1');
}

/**
 * A valid PDF with every page as a JPEG (annotations drawn in), plus the annotation summary
 * in the document info (/Subject), so the edits travel with the file.
 */
export function buildFlattenedPdf(pages: FlatPage[], summary: string[] = []): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes); offset += bytes.length;
  };
  const n = pages.length;
  const infoNum = 3 + n * 3;
  const offsets: number[] = [0];
  push('%PDF-1.4\n');
  offsets[1] = offset; push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  offsets[2] = offset; push(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`);
  pages.forEach((pg, i) => {
    const pageNum = 3 + i * 3, imgNum = 4 + i * 3, contentNum = 5 + i * 3;
    offsets[pageNum] = offset;
    push(`${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pg.width} ${pg.height}] /Resources << /XObject << /Im${i} ${imgNum} 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`);
    offsets[imgNum] = offset;
    push(`${imgNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpegBytes.length} >>\nstream\n`);
    push(pg.jpegBytes);
    push('\nendstream\nendobj\n');
    const content = `q ${pg.width} 0 0 ${pg.height} 0 0 cm /Im${i} Do Q`;
    offsets[contentNum] = offset;
    push(`${contentNum} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
  });
  offsets[infoNum] = offset;
  push(`${infoNum} 0 obj\n<< /Producer (PipReader) /Subject (${pdfString(summary.join(' | ') || 'No annotations')}) >>\nendobj\n`);
  const xref = offset;
  push(`xref\n0 ${infoNum + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= infoNum; i++) push(`${String(offsets[i] || 0).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${infoNum + 1} /Root 1 0 R /Info ${infoNum} 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const result = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) { result.set(chunk, pos); pos += chunk.length; }
  return result;
}

/** Starts a real browser download for a file the person asked for. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement('a');
  link.href = url; link.download = fileName; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
