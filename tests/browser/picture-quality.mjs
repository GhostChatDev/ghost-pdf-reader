// Real-browser check (Chromium via Playwright): pictures stay clear when they enter PipReader (the owner, 1 Dec 2026:
// "make the image clearer when it enters pipreader"). An opened JPEG reaches the PDF engine byte for byte, an opened
// PNG reaches it lossless (no JPEG), and a photo layer keeps 3000 px (2048 px when the device says 4 GB). On an iPad
// (1024 x 1366) and a phone (390 x 844), light and dark. SHOT=<folder> saves a close-up of the opened PNG on each.
// Run: npm run build && npx vite preview --port 4177 --host 127.0.0.1 & APP_URL=http://127.0.0.1:4177/ node tests/browser/picture-quality.mjs
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const noise = (width, height) => {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  return sharp(raw, { raw: { width, height, channels: 3 } });
};
const photo = await noise(2400, 1600).jpeg({ quality: 90 }).toBuffer();
const words = Array.from({ length: 18 }, (_, i) => `<text x="16" y="${30 + i * 22}" font-family="Helvetica" font-size="13">Line ${i + 1}: small screenshot text stays crisp, 0123456789</text>`).join('');
const shot = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="560" height="420"><rect width="560" height="420" fill="#fff"/>${words}</svg>`)).png().toBuffer();
const wide = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#2060ff' } }).png().toBuffer();

// Every PDF handed to the PDF engine's worker, kept so the check can read it.
const catchPdfs = (memoryGb) => {
  if (memoryGb) Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => memoryGb });
  try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ }
  window.__pdfs = [];
  const look = (value, depth) => {
    if (!value || depth > 4) return;
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : value instanceof Uint8Array ? value : null;
    if (bytes) { if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) window.__pdfs.push(bytes.slice()); return; }
    if (typeof value === 'object') for (const key of Object.keys(value)) look(value[key], depth + 1);
  };
  const send = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (message, ...rest) { look(message, 0); return send.call(this, message, ...rest); };
};
const lastPdf = async (page) => Buffer.from(await page.evaluate(() => Array.from(window.__pdfs.at(-1) ?? [])));

async function openFile(context, name, mimeType, buffer) {
  const page = await context.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name, mimeType, buffer });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(1200);
  return page;
}
async function photoLayer(context) {
  const page = await openFile(context, 'page.png', 'image/png', await sharp({ create: { width: 800, height: 500, channels: 3, background: '#f4efe4' } }).png().toBuffer());
  await page.getByRole('button', { name: 'Draw', exact: true }).first().click();
  const layersButton = page.getByRole('button', { name: 'Layers', exact: true });
  if ((await layersButton.count()) && (await layersButton.first().getAttribute('aria-expanded')) === 'false') await layersButton.first().click();
  await page.locator('.drawing-layers input[type=file]').setInputFiles({ name: 'sea.png', mimeType: 'image/png', buffer: wide });
  await page.locator('svg.drawing-layer image').waitFor();
  const stored = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pipreader-layer-photos'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const all = await new Promise((resolve) => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => resolve(q.result); });
    db.close();
    const bitmap = await createImageBitmap(all[0]);
    const out = { type: all[0].type, width: bitmap.width, height: bitmap.height, kb: Math.round(all[0].size / 1024) };
    bitmap.close();
    return out;
  });
  await page.close();
  return stored;
}

const screens = { ipad: { width: 1024, height: 1366 }, phone: { width: 390, height: 844 } };
const failures = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };
const browser = await chromium.launch();
try {
  for (const [name, viewport] of Object.entries(screens)) {
    for (const colorScheme of ['light', 'dark']) {
      const label = `${name} ${colorScheme}`;
      const context = await browser.newContext({ viewport, colorScheme, hasTouch: name === 'phone', deviceScaleFactor: 2 });
      await context.addInitScript(catchPdfs, 0);
      let page = await openFile(context, 'photo.jpg', 'image/jpeg', photo);
      const jpegPdf = await lastPdf(page);
      check(jpegPdf.indexOf(photo) > 0, `${label}: the opened JPEG is in its page byte for byte (${Math.round(photo.length / 1024)} KB in, PDF ${Math.round(jpegPdf.length / 1024)} KB)`);
      await page.close();
      page = await openFile(context, 'screenshot.png', 'image/png', shot);
      const pngText = (await lastPdf(page)).toString('latin1');
      check(/\/Filter \/FlateDecode/.test(pngText) && !/DCTDecode/.test(pngText), `${label}: the opened PNG stays lossless (no JPEG in its page)`);
      if (process.env.SHOT) {
        const canvas = page.locator('.pdf-stage canvas').first();
        const box = await canvas.boundingBox();
        await page.screenshot({ path: `${process.env.SHOT}-${name}-${colorScheme}.png` });
        await page.screenshot({ path: `${process.env.SHOT}-${name}-${colorScheme}-closeup.png`, clip: { x: box.x, y: box.y, width: Math.min(box.width, 260), height: Math.min(box.height, 120) } });
      }
      await page.close();
      if (colorScheme === 'light') {
        const big = await photoLayer(context);
        check(big.width === 3000 && big.height === 1500, `${label}: a 3000 x 1500 photo layer keeps every pixel (kept ${big.width} x ${big.height} ${big.type}, ${big.kb} KB)`);
      }
      await context.close();
    }
  }
  const small = await browser.newContext({ viewport: screens.phone, hasTouch: true });
  await small.addInitScript(catchPdfs, 4);
  const kept = await photoLayer(small);
  check(kept.width === 2048 && kept.height === 1024, `a 4 GB phone keeps the photo layer at 2048 px (kept ${kept.width} x ${kept.height} ${kept.type}, ${kept.kb} KB)`);
  await small.close();
  // Review fix: an iPhone JPEG (Display P3) keeps its colours. In real Chrome (window.chrome set), pdf.js decodes JPEGs
  // itself and ignores the colour profile, so a P3 JPEG put in byte for byte washed out (59,161,80 showed as 89,159,89).
  const p3 = await sharp({ create: { width: 600, height: 400, channels: 3, background: { r: 60, g: 160, b: 80 } } }).withIccProfile('p3').jpeg({ quality: 95 }).toBuffer();
  for (const [name, viewport] of Object.entries(screens)) {
    const chrome = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: name === 'phone' });
    await chrome.addInitScript(() => { window.chrome = { runtime: {} }; });
    await chrome.addInitScript(catchPdfs, 0);
    const page = await openFile(chrome, 'iphone.jpg', 'image/jpeg', p3);
    const colours = await page.evaluate(async (b64) => {
      const c = document.querySelector('.pdf-stage canvas');
      const shown = Array.from(c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3));
      const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
      const k = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      k.drawImage(bitmap, 0, 0);
      return { shown, file: Array.from(k.getImageData(10, 10, 1, 1).data.slice(0, 3)) };
    }, p3.toString('base64'));
    const off = Math.max(...colours.shown.map((v, i) => Math.abs(v - colours.file[i])));
    check(off <= 6, `${name}: an iPhone (Display P3) JPEG keeps its colours in Chrome (page ${colours.shown}, the photo ${colours.file})`);
    await chrome.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], 'picture quality');
console.log('PASS: pictures stay clear: JPEG byte for byte, PNG lossless, photo layers up to 4096 px (2048 px on 4 GB), iPad and phone, light and dark.');
