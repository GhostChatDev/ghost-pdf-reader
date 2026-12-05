// Pictures stay clear when they enter PipReader (tests/picture-quality.test.mjs; the owner, 1 Dec 2026: "make the image
// clearer when it enters pipreader"). Loaded only when a picture is opened or added as a layer, not with the app.
import { jpegPagesToPdf, jpegToPdf, type JpegPage } from './image-pdf.ts'; // .ts: the unit tests load it in Node

// A JPEG's size, colours and EXIF turn, read from its header (no decoding); null when it isn't a plain JPEG that a PDF
// can carry as it is (CMYK, arithmetic-coded, broken). wideColour: it carries a colour profile that isn't sRGB (an
// iPhone's Display P3, a camera's Adobe RGB), which pdf.js's own JPEG decoder (real Chrome) ignores: colours wash out.
export function jpegInfo(bytes: Uint8Array) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const u16 = (at: number, little = false) => (little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]);
  let orientation = 1, wideColour = false;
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
    if (marker === 0xe2 && String.fromCharCode(...bytes.subarray(i + 4, i + 15)) === 'ICC_PROFILE') wideColour = !srgbProfile(bytes.subarray(i + 18, i + 2 + u16(i + 2)));
    if (marker >= 0xc0 && marker <= 0xc2) {
      const components = bytes[i + 9];
      if (components !== 1 && components !== 3) return null;
      return { width: u16(i + 7), height: u16(i + 5), gray: components === 1, orientation, wideColour };
    }
    if (marker === 0xda) return null;
  }
  return null;
}

// An ICC profile with sRGB's red, green and blue (D50 XYZ, as every ICC profile stores them); a profile split over
// several segments, or any other primaries, is not taken for sRGB.
function srgbProfile(icc: Uint8Array) {
  const u32 = (at: number) => ((icc[at] << 24) | (icc[at + 1] << 16) | (icc[at + 2] << 8) | icc[at + 3]);
  const want: Record<string, number[]> = { rXYZ: [0.4361, 0.2225, 0.0139], gXYZ: [0.3851, 0.7169, 0.0971], bXYZ: [0.1431, 0.0606, 0.7141] };
  let found = 0;
  for (let n = 0, count = u32(128); n < count && 144 + n * 12 <= icc.length; n++) {
    const tag = String.fromCharCode(...icc.subarray(132 + n * 12, 136 + n * 12)), at = u32(136 + n * 12);
    if (!want[tag]) continue;
    if (at + 20 > icc.length || want[tag].some((v, k) => Math.abs(u32(at + 8 + k * 4) / 65536 - v) > 0.01)) return false;
    found++;
  }
  return found === 3;
}
// A JPEG goes into its page byte for byte only when it's upright, sRGB and no bigger than cap.
export function keepJpegAsIs(info: ReturnType<typeof jpegInfo>, cap: number) {
  return !!info && info.orientation === 1 && !info.wideColour && Math.max(info.width, info.height) <= cap;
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
  if (jpeg && keepJpegAsIs(jpeg, cap)) return jpegToPdfAsIs(bytes, jpeg);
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
