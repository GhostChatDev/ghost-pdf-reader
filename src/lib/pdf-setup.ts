// Loaded with the PDF engine, not at startup (so the app's first load stays small): tells pdf.js where its worker and
// its side files are.
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// The side files are copied into dist/pdfjs by vite.config.ts. Without them some books come out blank: cmaps for Chinese,
// Japanese and Korean text, standard_fonts for files that don't carry Helvetica or Times, wasm for scanned pages (JPEG
// 2000, JBIG2). Absolute URLs: the worker fetches them from assets/, where a relative path would point to the wrong folder.
export function pdfSideFiles() {
  const at = (folder: string) => new URL(`pdfjs/${folder}/`, document.baseURI).href;
  return { cMapUrl: at('cmaps'), cMapPacked: true, standardFontDataUrl: at('standard_fonts'), wasmUrl: at('wasm') };
}

/** Sets the worker and returns the options every getDocument call gets. */
export function pdfSetup(pdfjs: typeof import('pdfjs-dist')) {
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfSideFiles();
}
