import * as pdfjs from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

pdfjs.GlobalWorkerOptions.workerSrc = PdfWorker;

export const ACCEPTED = ['pdf', 'txt', 'docx', 'csv', 'xlsx'];
export type FileKind = (typeof ACCEPTED)[number];
export interface DocumentPage { number: number; text: string }
export interface ReaderDocument {
  id: string; name: string; size: number; kind: FileKind;
  pages: DocumentPage[]; pdf?: pdfjs.PDFDocumentProxy;
  structured?: string[][][];
}

const extension = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';
const plainPages = (text: string): DocumentPage[] => {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  if (!clean) return [{ number: 1, text: '' }];
  const words = clean.split(/\s+/);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 550) chunks.push(words.slice(i, i + 550).join(' '));
  return chunks.map((chunk, i) => ({ number: i + 1, text: chunk }));
};

export async function parseDocument(file: File): Promise<ReaderDocument> {
  const kind = extension(file.name) as FileKind;
  if (!ACCEPTED.includes(kind)) throw new Error(`“${file.name}” isn’t supported. Choose a PDF, TXT, DOCX, CSV or XLSX file.`);
  if (file.size > 100 * 1024 * 1024) throw new Error('That file is over 100 MB. Choose a smaller document.');
  const base = { id: crypto.randomUUID(), name: file.name, size: file.size, kind };
  const buffer = await file.arrayBuffer();
  if (kind === 'pdf') {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
    const pages: DocumentPage[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      pages.push({ number: i, text: content.items.map((item) => ('str' in item ? item.str : '')).join(' ') });
    }
    return { ...base, pages, pdf };
  }
  if (kind === 'txt') return { ...base, pages: plainPages(await file.text()) };
  if (kind === 'docx') {
    const { value } = await mammoth.convertToHtml({ arrayBuffer: buffer });
    const element = new DOMParser().parseFromString(value, 'text/html');
    return { ...base, pages: plainPages(element.body.textContent ?? '') };
  }
  const workbook = XLSX.read(buffer, { type: 'array' });
  const structured = workbook.SheetNames.map((name) => XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[name], { header: 1, raw: false }));
  const pages = workbook.SheetNames.map((name, i) => ({ number: i + 1, text: `${name}\n${structured[i].map((row) => row.join(', ')).join('\n')}` }));
  return { ...base, pages, structured };
}

export function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
