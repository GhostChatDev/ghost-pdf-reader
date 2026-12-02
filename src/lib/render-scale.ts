// Sharp pages at every zoom (tests/render-scale.test.mjs). One bitmap pixel per CSS pixel looked blurry on every iPad
// and phone (the owner, 1 Dec 2026: "when zoom out its blur.. dont blur it..make it clear"): a page now gets as many
// pixels as the screen shows. Loaded with the first page (PdfViewer.tsx), not with the app.
import type { PDFPageProxy } from 'pdfjs-dist';

export const MAX_CANVAS_PIXELS = 16_777_216; // iOS Safari draws a bigger canvas blank

export function pageBitmap({ width, height, dpr, memoryGb }: { width: number; height: number; dpr: number; memoryGb?: number }) {
  let ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  if (memoryGb && memoryGb <= 4) ratio = Math.min(ratio, 2); // a 4 GB phone: 2x is sharp enough and half the memory of 3x
  const fits = (r: number) => Math.ceil(width * r) * Math.ceil(height * r) <= MAX_CANVAS_PIXELS;
  if (!fits(ratio)) ratio = Math.sqrt(MAX_CANVAS_PIXELS / (width * height));
  while (!fits(ratio)) ratio *= 0.995; // the rounding up can still go just over
  return { ratio, width: Math.ceil(width * ratio), height: Math.ceil(height * ratio) };
}

// Draws one page on its canvas at that size, shown at the page's size on screen. Gives back the drawing (to cancel),
// the page's size on screen and at 100%, and the 100% view (its text is placed with it).
export function drawPage(pdfPage: PDFPageProxy, canvas: HTMLCanvasElement, zoom: number, rotation: number) {
  const turn = (pdfPage.rotate + rotation) % 360;
  const viewport = pdfPage.getViewport({ scale: zoom, rotation: turn });
  const scale1 = pdfPage.getViewport({ scale: 1, rotation: turn });
  const memoryGb = (navigator as { deviceMemory?: number }).deviceMemory;
  const bitmap = pageBitmap({ width: viewport.width, height: viewport.height, dpr: window.devicePixelRatio, memoryGb });
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const transform = [bitmap.width / viewport.width, 0, 0, bitmap.height / viewport.height, 0, 0];
  const size = { width: viewport.width, height: viewport.height, pageWidth: scale1.width, pageHeight: scale1.height };
  return { size, scale1, task: pdfPage.render({ canvas, canvasContext: context, viewport, transform }) };
}
