import type { PDFDocumentProxy } from 'pdfjs-dist';
import { documentKey } from './storage';

// The PDF engine (pdf.js, about 400 kB of script) loads with the first PDF, not with the app: the home screen, pictures
// and text files start faster on a slow phone. Once loaded it stays (and the offline cache keeps a copy).
// When that download fails, the browser keeps the failure until the page reloads: say so plainly.
export class EngineLoadError extends Error {
  constructor() { super('The PDF part of PipReader didn’t load. Check your connection, then reload the page. Your files are safe on this device.'); }
}
let engine: Promise<typeof import('pdfjs-dist')> | null = null;
let sideFiles = {}; // pdf-setup.ts: cMaps, standard fonts and image decoders, so no book comes out blank
function pdfEngine() {
  engine ??= Promise.all([import('pdfjs-dist'), import('./pdf-setup')]).then(([pdfjs, setup]) => {
    sideFiles = setup.pdfSetup(pdfjs);
    return pdfjs;
  }, () => {
    engine = null; // tried again with the next PDF (a browser may still need a reload for it to work)
    throw new EngineLoadError();
  });
  return engine;
}
export type ReaderDocument = {
  id: string;
  /** Instance id: unique per open, so a duplicate never shares the original's chat or strokes. */
  instanceId: string;
  name: string;
  kind: 'pdf' | 'text';
  file?: File;
  text: string;
  pdf?: PDFDocumentProxy;
  pageCount: number;
  favorite?: boolean;
  folder?: string;
  bookmarks?: number[];
  lastPage?: number;
  openedAt?: number; // when it was last opened (the home screen and the library say "2 hours ago")
  /** Set while the PDF's text is still being read (lib/pdf-text.ts): how many pages so far. `text` is '' until all are read. */
  textPagesRead?: number;
};

// What search, read aloud and Ask Pip say while the text is still being read.
export function readingNote(doc: ReaderDocument) {
  if (doc.textPagesRead === undefined) return '';
  return doc.textPagesRead ? `Reading the text: page ${doc.textPagesRead} of ${doc.pageCount}…` : 'Reading the text…';
}
import { extensions, fileProblem } from './search';
import { imageExtensions } from './image-pdf';
export { extensions, matchingPage, matchingSnippets, textOfPage } from './search';
export const accept = extensions.map((extension) => `.${extension}`).join(',');

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function getOfficeText(file: File, extension: string) {
  const buffer = await file.arrayBuffer();
  // Loaded on demand so the first page load stays small.
  if (extension === 'docx') {
    const mammoth = (await import('mammoth')).default;
    return (await mammoth.extractRawText({ arrayBuffer: buffer })).value;
  }
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  return workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    return `${name}\n${XLSX.utils.sheet_to_csv(sheet)}`;
  }).join('\n\n');
}

// A document's id comes from its name, size and bytes: the same file opened again is found again (with its drawings).
export async function documentIdOf(file: File): Promise<string> {
  return `${file.name}:${file.size}:${documentKey(await file.arrayBuffer())}`;
}

export async function parseDocument(file: File, password?: string): Promise<ReaderDocument> {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const problem = fileProblem(file.name, file.size);
  if (problem) throw new Error(problem);
  const id = await documentIdOf(file);
  const isImage = imageExtensions.includes(extension);
  // Markdown becomes pages too (markdown-pages.ts, loaded only when one is opened), with each page's text.
  const isMarkdown = extension === 'md' || extension === 'markdown';
  const pages = isMarkdown ? await (await import('./markdown-pages')).markdownFileToPdf(file) : null;
  if (extension === 'pdf' || isImage || pages) {
    let pdf: PDFDocumentProxy;
    try {
      // Images become a one-page PDF in the browser, so zoom, drawing and export all work on them.
      const data = pages ? pages.pdf : isImage ? await (await import('./picture-quality')).imageFileToPdf(file) : await file.arrayBuffer();
      pdf = await (await pdfEngine()).getDocument({ data, password: isImage ? undefined : password || undefined, ...sideFiles }).promise;
    } catch (error) {
      const err = error as { name?: string; code?: number; message?: string };
      if (err?.name === 'PasswordException' || /password/i.test(err?.message ?? '')) {
        throw new Error(password ? 'Access denied: incorrect PDF password.' : 'This PDF is password-protected. Enter its password in the Open dialog to unlock it.');
      }
      throw error;
    }
    // A PDF opens at once, so page 1 shows straight away; its text is read afterwards (lib/pdf-text.ts).
    const text = pages ? pages.pageTexts.map((t, i) => `Page ${i + 1}\n${t}\n\n`).join('') : '';
    return { id, instanceId: crypto.randomUUID(), name: file.name, kind: 'pdf', file, pdf, text, pageCount: pdf.numPages, favorite: false, folder: 'General', bookmarks: [], lastPage: 1, ...(pages ? {} : { textPagesRead: 0 }) };
  }
  // Markdown and every other text-based type are read as plain text; only DOCX/XLSX need a parser.
  const isOffice = extension === 'docx' || extension === 'xlsx';
  const isPlainText = extension === 'txt' || extension === 'md' || extension === 'markdown' || extension === 'csv' || !isOffice;
  const text = isPlainText ? await file.text() : await getOfficeText(file, extension);
  return { id, instanceId: crypto.randomUUID(), name: file.name, kind: 'text', file, text, pageCount: 1, favorite: false, folder: 'General', bookmarks: [], lastPage: 1 };
}

export async function fetchDocumentFromUrl(rawUrl: string, password?: string): Promise<ReaderDocument> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid http:// or https:// link to a document.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http:// and https:// shared links are supported.');
  }
  const response = await fetch(parsed.toString());
  if (!response.ok) throw new Error(`Could not download shared link (HTTP ${response.status}).`);
  const blob = await response.blob();
  const pathName = parsed.pathname.split('/').filter(Boolean).pop() || 'shared-document.pdf';
  const fileName = pathName.includes('.') ? pathName : `${pathName}.pdf`;
  const file = new File([blob], fileName, { type: blob.type || 'application/pdf' });
  return parseDocument(file, password);
}

