// Wraps one JPEG image in a minimal one-page PDF, so photos open in the PDF reader
// (zoom, drawing, export) without any extra library. Runs fully in the browser.
// HEIC (an iPhone's photos) opens where the browser can read it (Safari); elsewhere imageFileToPdf (picture-quality.ts,
// loaded only when a picture is opened) says so plainly.
export const imageExtensions = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'heic', 'heif'];

export function jpegToPdf(jpeg: Uint8Array, width: number, height: number): Uint8Array {
  return jpegPagesToPdf([{ jpeg, width, height }]);
}

// JPEG pictures as the pages of one PDF. width and height: the page's size; pixels: the picture's, when they differ
// (Markdown pages are drawn at 2x, markdown-pages.ts).
// filter FlateDecode: raw RGB (or gray) pixels, zlib-packed, kept exactly (a PNG stays sharp).
export type JpegPage = { jpeg: Uint8Array; width: number; height: number; pixels?: [number, number]; filter?: 'DCTDecode' | 'FlateDecode'; gray?: boolean };
export function jpegPagesToPdf(pages: JpegPage[]): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: string) => { offsets.push(length); push(body); };
  push('%PDF-1.4\n');
  object('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  object(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);
  pages.forEach(({ jpeg, width, height, pixels, filter = 'DCTDecode', gray }, i) => {
    const [page, image, contents] = [3 + i * 3, 4 + i * 3, 5 + i * 3];
    const content = `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`;
    object(`${page} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${contents} 0 R >>\nendobj\n`);
    offsets.push(length);
    push(`${image} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixels?.[0] ?? width} /Height ${pixels?.[1] ?? height} /ColorSpace /${gray ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /${filter} /Length ${jpeg.length} >>\nstream\n`);
    push(jpeg);
    push('\nendstream\nendobj\n');
    object(`${contents} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
  });
  const xref = length;
  const count = 3 + pages.length * 3;
  push(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}
