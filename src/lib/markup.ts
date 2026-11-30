// Shared rendering helpers: draw saved strokes onto any 2D canvas context and
// rasterize one PDF page (with rotation) to an off-screen canvas.
import { strokeSegmentWidth } from '../components/DrawingTools';
import type { Stroke } from '../components/DrawingTools';
import type { PDFPageProxy } from 'pdfjs-dist';
import { layerStack, paintLayers, type Layers } from './layers';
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
    context.globalAlpha = stroke.tool === 'highlighter' ? stroke.opacity * 0.42 : stroke.opacity;
    context.globalCompositeOperation = stroke.tool === 'highlighter' ? 'multiply' : 'source-over';
    context.strokeStyle = stroke.color;
    for (let i = 1; i < stroke.points.length; i++) {
      const previous = stroke.points[i - 1];
      const point = stroke.points[i];
      const middleX = (previous.x + point.x) / 2;
      const middleY = (previous.y + point.y) / 2;
      context.lineWidth = strokeSegmentWidth(stroke, previous, point);
      context.beginPath();
      context.moveTo(previous.x, previous.y);
      context.quadraticCurveTo(previous.x, previous.y, middleX, middleY);
      context.quadraticCurveTo(point.x, point.y, point.x, point.y);
      context.stroke();
    }
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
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
