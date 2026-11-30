// Shared rendering helpers: draw saved strokes onto any 2D canvas context and
// rasterize one PDF page (with rotation) to an off-screen canvas.
import { strokeSegmentWidth } from '../components/DrawingTools';
import type { Stroke } from '../components/DrawingTools';
import type { PDFPageProxy } from 'pdfjs-dist';
import { layerStack, paintLayers, type Layers } from './layers';
import { brushLook, brushWidth } from './brushes';
import { photoImages } from './layer-photos';

export function drawStrokes(context: CanvasRenderingContext2D, strokes: Stroke[]): void {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of strokes) {
    if (stroke.tool === 'note' && stroke.points[0]) {
      const origin = stroke.points[0];
      context.save();
      context.globalAlpha = 0.96;
      context.globalCompositeOperation = 'source-over';
      context.fillStyle = '#fff3b0';
      context.strokeStyle = stroke.color;
      context.lineWidth = 1.5;
      context.fillRect(origin.x, origin.y, 140, 54);
      context.strokeRect(origin.x, origin.y, 140, 54);
      context.fillStyle = '#232726';
      context.font = '12px sans-serif';
      context.fillText((stroke.noteText || '').slice(0, 22), origin.x + 8, origin.y + 22);
      context.restore();
      continue;
    }
    // PipReader's own brushes (lib/brushes.ts), as on screen: soft ones blurred, watercolour deepening where it
    // overlaps, crayon with its grain (drawn on its own sheet first, so the grain never cuts into the page below).
    const look = brushLook(stroke);
    const target = look.grain ? grainSheet(context) : null;
    const ctx = target ?? context;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = (stroke.tool === 'highlighter' ? stroke.opacity * 0.42 : stroke.opacity) * look.alpha;
    ctx.globalCompositeOperation = stroke.tool === 'highlighter' || look.multiply ? 'multiply' : 'source-over';
    if (look.blur && 'filter' in ctx) ctx.filter = `blur(${look.blur * Math.abs(ctx.getTransform?.().a || 1)}px)`;
    ctx.strokeStyle = stroke.color;
    const n = stroke.points.length - 1;
    for (let i = 1; i < stroke.points.length; i++) {
      const previous = stroke.points[i - 1];
      const point = stroke.points[i];
      const middleX = (previous.x + point.x) / 2;
      const middleY = (previous.y + point.y) / 2;
      ctx.lineWidth = brushWidth(stroke, previous, point, i - 1, n) ?? strokeSegmentWidth(stroke, previous, point);
      ctx.beginPath();
      ctx.moveTo(previous.x, previous.y);
      ctx.quadraticCurveTo(previous.x, previous.y, middleX, middleY);
      ctx.quadraticCurveTo(point.x, point.y, point.x, point.y);
      ctx.stroke();
    }
    ctx.restore();
    if (target) { punchGrain(target, stroke.id); context.save(); context.setTransform(1, 0, 0, 1, 0, 0); context.drawImage(target.canvas, 0, 0); context.restore(); }
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

// A clear sheet the size of the canvas, with the same transform, for one crayon stroke (null without a DOM: tests).
function grainSheet(context: CanvasRenderingContext2D): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined' || !context.canvas) return null;
  const sheet = document.createElement('canvas');
  sheet.width = context.canvas.width;
  sheet.height = context.canvas.height;
  const ctx = sheet.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(context.getTransform());
  return ctx;
}

// Crayon grain: tiny holes where the paper shows, the same for a stroke every time (seeded by its id).
function punchGrain(ctx: CanvasRenderingContext2D, id: string): void {
  let seed = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 2147483647, 7) || 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  const dots = Math.round((width * height) / 90);
  for (let i = 0; i < dots; i++) ctx.fillRect(Math.floor(random() * width), Math.floor(random() * height), 1 + Math.round(random()), 1);
  ctx.restore();
}

// With the page's layers (lib/layers.ts): on top of the page, its Background, then each shown layer's fill, photo and
// strokes at its opacity, in the same order as on screen. Without them, the strokes as given.
export async function rasterizePage(pdfPage: PDFPageProxy, rotation: number, strokes: Stroke[], layers?: Layers): Promise<HTMLCanvasElement> {
  const viewport = pdfPage.getViewport({ scale: 1, rotation: (pdfPage.rotate + rotation) % 360 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width * 2);
  canvas.height = Math.ceil(viewport.height * 2);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create an image in this browser.');
  await pdfPage.render({ canvas, canvasContext: context, viewport, transform: [2, 0, 0, 2, 0, 0] }).promise;
  context.scale(2, 2);
  if (!layers) { drawStrokes(context, strokes); return canvas; }
  const stack = layerStack(strokes, layers);
  const photos = await photoImages(stack.layers.flatMap((layer) => (layer.photo ? [layer.photo.id] : [])));
  const spare: { canvas?: HTMLCanvasElement; ctx?: CanvasRenderingContext2D } = {}; // one canvas for every faded layer
  const layerCanvas = () => {
    if (!spare.canvas || !spare.ctx) {
      spare.canvas = document.createElement('canvas');
      spare.canvas.width = canvas.width;
      spare.canvas.height = canvas.height;
      const ctx = spare.canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to create an image in this browser.');
      ctx.scale(2, 2);
      spare.ctx = ctx;
    }
    return { canvas: spare.canvas, ctx: spare.ctx };
  };
  try {
    paintLayers(context, stack, { width: viewport.width, height: viewport.height }, { photo: (id) => photos.get(id), drawStrokes, layerCanvas });
  } finally {
    photos.forEach((picture) => picture.close()); // let go of the decoded pictures and the spare canvas (4 GB phones)
    if (spare.canvas) spare.canvas.width = 0;
  }
  return canvas;
}
