// Pictures stay clear when they enter PipReader (tests/picture-quality.test.mjs; the owner, 1 Dec 2026: "make the image
// clearer when it enters pipreader"). Loaded only when a picture is opened or added as a layer, not with the app.
import { jpegPagesToPdf, jpegToPdf, type JpegPage } from './image-pdf.ts'; // .ts: the unit tests load it in Node

// A JPEG's size, colours and EXIF turn, read from its header (no decoding); null when it isn't a plain JPEG that a PDF
// can carry as it is (CMYK, arithmetic-coded, broken).
export function jpegInfo(bytes: Uint8Array) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const u16 = (at: number, little = false) => (little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]);
  let orientation = 1;
  for (let i = 2; i + 9 < bytes.length; i += 2 + u16(i + 2)) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xe1 && String.fromCharCode(...bytes.subarray(i + 4, i + 8)) === 'Exif') {
      const tiff = i + 10, little = bytes[tiff] === 0x49;
      const u32 = (at: number) => (little ? u16(at, true) + u16(at + 2, true) * 65536 : u16(at) * 65536 + u16(at + 2));
      const ifd = tiff + u32(tiff + 4);
      for (let n = 0; n < u16(ifd, little) && ifd + 14 + n * 12 < bytes.length; n++) {
        if (u16(ifd + 2 + n * 12, little) === 0x0112) orientation = u16(ifd + 10 + n * 12, little);
      }
    }
    if (marker >= 0xc0 && marker <= 0xc2) {
      const components = bytes[i + 9];
      if (components !== 1 && components !== 3) return null;
      return { width: u16(i + 7), height: u16(i + 5), gray: components === 1, orientation };
    }
    if (marker === 0xda) return null;
  }
  return null;
}

// The longest side a picture keeps: 4096 px, and less on a phone with 4 GB or less (it says how much it has; Safari
// doesn't, like render-scale.ts). The owner, 1 Dec 2026: "make the image clearer when it enters pipreader".
export function pictureCap(memoryGb: number | undefined, small: number) {
  return memoryGb && memoryGb <= 4 ? small : 4096;
}
export const deviceMemory = () => (typeof navigator === 'undefined' ? undefined : (navigator as { deviceMemory?: number }).deviceMemory);

// Pixels as a lossless PDF picture: RGB from RGBA, zlib-packed (no JPEG blur on text in a screenshot).
export async function losslessPage(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Promise<JpegPage> {
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, o = 0; i < rgba.length; i += 4, o += 3) { rgb[o] = rgba[i]; rgb[o + 1] = rgba[i + 1]; rgb[o + 2] = rgba[i + 2]; }
  const packed = await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  return { jpeg: new Uint8Array(packed), width, height, filter: 'FlateDecode' };
}

// Decodes an image file in the browser and returns a one-page PDF of it. A JPEG that's upright and small enough goes in
// byte for byte (no second compression); a PNG stays lossless; anything else is re-made as a JPEG at 92%.
export async function imageFileToPdf(file: File): Promise<Uint8Array> {
  const cap = pictureCap(deviceMemory(), 3000);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const jpeg = jpegInfo(bytes);
  if (jpeg && jpeg.orientation === 1 && Math.max(jpeg.width, jpeg.height) <= cap) return jpegToPdfAsIs(bytes, jpeg);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`“${file.name}” couldn’t be decoded by this browser. Try saving it as PNG or JPG.`);
  }
  const scale = Math.min(1, cap / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t draw images.');
  context.fillStyle = '#ffffff'; // transparent PNG areas become white, not black
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (png && typeof CompressionStream !== 'undefined') {
    const page = await losslessPage(context.getImageData(0, 0, width, height).data, width, height);
    canvas.width = 0;
    return jpegPagesToPdf([page]);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  canvas.width = 0;
  if (!blob) throw new Error(`“${file.name}” couldn’t be converted.`);
  return jpegToPdf(new Uint8Array(await blob.arrayBuffer()), width, height);
}
export function jpegToPdfAsIs(bytes: Uint8Array, { width, height, gray }: { width: number; height: number; gray: boolean }) {
  return jpegPagesToPdf([{ jpeg: bytes, width, height, gray }]);
}
