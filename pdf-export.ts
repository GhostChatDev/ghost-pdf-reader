// Build a minimal valid PDF from JPEG-encoded page images (DCTDecode).
// No external dependency; used by ExportMarkedPage and PageDesigner.

export type PdfPageImage = { width: number; height: number; jpegBytes: Uint8Array };

export function buildFlattenedPdf(pages: PdfPageImage[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  function push(data: Uint8Array | string) {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes);
    offset += bytes.length;
  }
  const n = pages.length;
  const offsets: number[] = [0];
  push('%PDF-1.4\n');
  offsets[1] = offset;
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  offsets[2] = offset;
  push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${n} >>\nendobj\n`);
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
  const xrefOffset = offset;
  const total = 2 + n * 3;
  push(`xref\n0 ${total + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= total; i++) push(`${String(offsets[i] || 0).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);
  const len = chunks.reduce((s, c) => s + c.length, 0);
  const result = new Uint8Array(len);
  let pos = 0;
  for (const c of chunks) { result.set(c, pos); pos += c.length; }
  return result;
}

export async function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.92): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('Could not rasterize canvas.');
  return new Uint8Array(await blob.arrayBuffer());
}

export function downloadBytes(bytes: Uint8Array, name: string, type: string) {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
