// Pictures stay clear when they enter PipReader (the owner, 1 Dec 2026: "make the image clearer when it enters
// pipreader"). A JPEG goes into its page byte for byte (no second JPEG pass), a PNG stays lossless, and a photo layer
// keeps up to 4096 px on its long side (2048 px on a 4 GB phone). The browser half: tests/browser/picture-quality.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import sharp from 'sharp';
import { jpegPagesToPdf } from '../src/lib/image-pdf.ts';
import { jpegInfo, jpegToPdfAsIs, keepJpegAsIs, losslessPage, pictureCap } from '../src/lib/picture-quality.ts';
import { downscaleSize } from '../src/lib/layers.ts';

const noise = (width, height, channels = 3) => {
  const raw = Buffer.alloc(width * height * channels);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  return sharp(raw, { raw: { width, height, channels } });
};

test('a JPEG goes into its page byte for byte, at its own size', async () => {
  const jpeg = new Uint8Array(await noise(1200, 800).jpeg({ quality: 90 }).toBuffer());
  const info = jpegInfo(jpeg);
  assert.deepEqual(info, { width: 1200, height: 800, gray: false, orientation: 1, wideColour: false });
  const pdf = Buffer.from(jpegToPdfAsIs(jpeg, info));
  assert.ok(pdf.indexOf(Buffer.from(jpeg)) > 0, 'the JPEG bytes in the page equal the input');
  assert.match(pdf.toString('latin1'), /\/Width 1200 \/Height 800 \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode \/Length \d+/);
  // Progressive and gray JPEGs too.
  const gray = new Uint8Array(await noise(300, 200, 1).toColourspace('b-w').jpeg({ progressive: true }).toBuffer());
  assert.deepEqual(jpegInfo(gray), { width: 300, height: 200, gray: true, orientation: 1, wideColour: false });
  assert.match(Buffer.from(jpegToPdfAsIs(gray, jpegInfo(gray))).toString('latin1'), /\/ColorSpace \/DeviceGray/);
});

test('a JPEG that is turned (phone EXIF) or CMYK is not taken as it is', async () => {
  const turned = new Uint8Array(await noise(400, 300).withMetadata({ orientation: 6 }).jpeg().toBuffer());
  assert.equal(jpegInfo(turned)?.orientation, 6, 'turned photos are re-drawn upright');
  const cmyk = new Uint8Array(await noise(100, 100).toColourspace('cmyk').jpeg().toBuffer());
  assert.equal(jpegInfo(cmyk), null, 'CMYK is re-drawn as RGB');
  assert.equal(jpegInfo(new Uint8Array(await noise(10, 10).png().toBuffer())), null, 'a PNG is not a JPEG');
});

test('a PNG stays a PNG: lossless pixels in the page, not JPEG', async () => {
  const { data, info } = await noise(64, 48).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const page = await losslessPage(new Uint8Array(data), info.width, info.height);
  assert.equal(page.filter, 'FlateDecode');
  const rgb = inflateSync(page.jpeg);
  assert.equal(rgb.length, 64 * 48 * 3);
  for (let p = 0; p < 64 * 48; p++) for (let c = 0; c < 3; c++) assert.equal(rgb[p * 3 + c], data[p * 4 + c], `pixel ${p} exactly as it was`);
  const text = Buffer.from(jpegPagesToPdf([page])).toString('latin1');
  assert.match(text, /\/Filter \/FlateDecode/);
  assert.doesNotMatch(text, /DCTDecode/);
});

test('photo layers: 4096 px above 4 GB, 2048 px at 4 GB', () => {
  assert.equal(pictureCap(8, 2048), 4096);
  assert.equal(pictureCap(4, 2048), 2048);
  assert.equal(pictureCap(2, 2048), 2048);
  assert.equal(pictureCap(undefined, 2048), 4096, 'Safari says nothing (like render-scale.ts)');
  assert.deepEqual(downscaleSize(4032, 3024, pictureCap(8, 2048)), { width: 4032, height: 3024 }, 'a phone photo keeps every pixel');
  assert.deepEqual(downscaleSize(8064, 6048, pictureCap(8, 2048)), { width: 4096, height: 3072 }, 'a 48 MP photo');
  assert.deepEqual(downscaleSize(4032, 3024, pictureCap(4, 2048)), { width: 2048, height: 1536 }, 'a 4 GB phone');
});

// Review fix: pdf.js draws a JPEG with its own decoder in real Chrome (and wherever ImageDecoder is missing), and that
// decoder ignores the JPEG's colour profile. An iPhone photo (Display P3) went in byte for byte and showed washed-out
// colours (green 59,161,80 showed as 89,159,89). Such a JPEG is redrawn into sRGB, as before; a plain or sRGB JPEG
// still goes in as it is.
test('a JPEG with a wide colour profile (iPhone Display P3) is redrawn, a plain or sRGB one is kept as it is', async () => {
  const make = (profile) => {
    const image = sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 60, g: 160, b: 80 } } });
    return (profile ? image.withIccProfile(profile) : image).jpeg().toBuffer().then((b) => new Uint8Array(b));
  };
  const [plain, srgb, p3] = await Promise.all([make(null), make('srgb'), make('p3')]);
  assert.equal(jpegInfo(plain)?.wideColour, false, 'no profile: sRGB');
  assert.equal(jpegInfo(srgb)?.wideColour, false, 'an sRGB profile');
  assert.equal(jpegInfo(p3)?.wideColour, true, 'Display P3 (every iPhone JPEG)');
  assert.equal(keepJpegAsIs(jpegInfo(plain), 3000), true);
  assert.equal(keepJpegAsIs(jpegInfo(srgb), 3000), true);
  assert.equal(keepJpegAsIs(jpegInfo(p3), 3000), false, 'a P3 photo is redrawn, so its colours stay right');
  assert.equal(keepJpegAsIs(jpegInfo(plain), 32), false, 'too big: redrawn smaller');
});
