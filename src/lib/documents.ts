import * as pdfjs from 'pdfjs-dist';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export type ReaderDocument = {
  id: string;
  name: string;
  kind: 'pdf' | 'text';
  file?: File;
  text: string;
  pdf?: pdfjs.PDFDocumentProxy;
  pageCount: number;
};
export const extensions = ['pdf', 'txt', 'docx', 'csv', 'xlsx'];
export const accept = extensions.map((extension) => `.${extension}`).join(',');

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function getOfficeText(file: File, extension: string) {
  const buffer = await file.arrayBuffer();
  if (extension === 'docx') return (await mammoth.extractRawText({ arrayBuffer: buffer })).value;
  const workbook = XLSX.read(buffer, { type: 'array' });
  return workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    return `${name}\n${XLSX.utils.sheet_to_csv(sheet)}`;
  }).join('\n\n');
}

export async function parseDocument(file: File): Promise<ReaderDocument> {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const id = crypto.randomUUID();
  if (!extensions.includes(extension)) {
    throw new Error(`“${file.name}” isn’t supported. Choose PDF, TXT, DOCX, CSV or XLSX.`);
  }
  if (file.size > 25 * 1024 * 1024) throw new Error('Files must be smaller than 25 MB.');
  if (extension === 'pdf') {
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = '';
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      text += `Page ${pageNumber}\n${content.items.map((item) => ('str' in item ? item.str : '')).join(' ')}\n\n`;
    }
    return { id, name: file.name, kind: 'pdf', file, pdf, text, pageCount: pdf.numPages };
  }
  const text = extension === 'txt' || extension === 'csv'
    ? await file.text()
    : await getOfficeText(file, extension);
  return { id, name: file.name, kind: 'text', text, pageCount: 1 };
}

function searchExpression(query: string) {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
}

export function matchingPage(text: string, query: string, occurrence: number) {
  const match = [...text.matchAll(searchExpression(query))][occurrence];
  if (!match) return 1;
  const markers = [...text.slice(0, match.index).matchAll(/(?:^|\n)Page (\d+)\n/g)];
  return Number(markers.at(-1)?.[1] ?? 1);
}

export function matchingSnippets(text: string, query: string) {
  if (!query.trim()) return [];
  return [...text.matchAll(searchExpression(query))].slice(0, 30).map((match) => {
    const start = Math.max(0, match.index - 80);
    const end = Math.min(text.length, match.index + match[0].length + 120);
    return text.slice(start, end).replace(/\s+/g, ' ');
  });
}
