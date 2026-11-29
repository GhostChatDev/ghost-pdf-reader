// Builds the "Download" file in the browser: every page flattened with its
// annotations drawn in, plus the annotations themselves as JSON inside the PDF
// so the edits survive as data, not only as pixels. Nothing is uploaded.
import type { Stroke } from './storage';

export type FlatPage = { width: number; height: number; jpegBytes: Uint8Array };

/** The edits stored in the downloaded file, keyed by page number. */
export function annotationPayload(documentName: string, byPage: Record<number, Stroke[]>) {
  const pages: Record<string, Stroke[]> = {};
  for (const [page, strokes] of Object.entries(byPage)) if (strokes.length) pages[page] = strokes;
  return JSON.stringify({ app: 'PipReader', version: 1, document: documentName, pages });
}

/** A valid PDF: one JPEG image per page, plus a /PipReaderAnnotations JSON stream. */
export function buildAnnotatedPdf(pages: FlatPage[], annotationsJson = ''): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (data: Uint8Array | string) => { const bytes = typeof data === 'string' ? enc.encode(data) : data; chunks.push(bytes); offset += bytes.length; };
  const n = pages.length;
  const annotNum = 3 + n * 3;
  const json = enc.encode(annotationsJson);
  const offsets: number[] = [0];
  push('%PDF-1.4\n');
  offsets[1] = offset;
  push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R${json.length ? ` /PipReaderAnnotations ${annotNum} 0 R` : ''} >>\nendobj\n`);
  offsets[2] = offset;
  push(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`);
  pages.forEach((pg, i) => {
    const pageNum = 3 + i * 3; const imgNum = pageNum + 1; const contentNum = pageNum + 2;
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
  let total = 2 + n * 3;
  if (json.length) {
    offsets[annotNum] = offset;
    push(`${annotNum} 0 obj\n<< /Type /EmbeddedFile /Subtype /application#2Fjson /Length ${json.length} >>\nstream\n`);
    push(json);
    push('\nendstream\nendobj\n');
    total = annotNum;
  }
  const xref = offset;
  push(`xref\n0 ${total + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= total; i++) push(`${String(offsets[i] || 0).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

/** Reads the annotations back out of a downloaded PipReader PDF. */
export function readAnnotations(pdf: Uint8Array): { pages: Record<string, Stroke[]> } | null {
  const text = new TextDecoder('latin1').decode(pdf);
  const match = text.match(/\/Subtype \/application#2Fjson \/Length (\d+) >>\nstream\n/);
  if (match?.index === undefined) return null;
  const start = match.index + match[0].length;
  return JSON.parse(new TextDecoder().decode(pdf.slice(start, start + Number(match[1]))));
}
