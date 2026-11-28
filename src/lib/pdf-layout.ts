// The clickable text layer is laid out at scale 1 and scaled up by CSS.
// Scaling must start from the top-left corner, or the layer drifts away from
// the canvas whenever zoom is not 100%.
export function textLayerStyle(pageWidth: number, pageHeight: number, zoom: number) {
  return { transform: `scale(${zoom})`, transformOrigin: '0 0', width: pageWidth / zoom, height: pageHeight / zoom };
}

// Where a point at (x, y) in scale-1 layout ends up on screen after the scale.
export function scaledPoint(x: number, y: number, zoom: number, origin: [number, number] = [0, 0]) {
  return { x: origin[0] + (x - origin[0]) * zoom, y: origin[1] + (y - origin[1]) * zoom };
}

// Opens each file on its own, so one broken file never discards the good ones.
export async function importEach<T>(files: File[], parse: (file: File) => Promise<T>) {
  const imported: T[] = [];
  const errors: string[] = [];
  for (const file of files) {
    try { imported.push(await parse(file)); }
    catch (reason) { errors.push(`${file.name}: ${reason instanceof Error ? reason.message : 'could not be opened.'}`); }
  }
  return { imported, errors };
}
