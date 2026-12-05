// Real-browser check (Chromium via Playwright): layers like Procreate's (the owner, 30 Nov 2026). Add a photo as a
// layer (kept at most 4096 px, fitted inside the page), fade it to 50%, give the page a Background colour, draw, hide
// and show, reload (all kept), export a PNG (Background, fill, photo, strokes and opacity in the right order), the
// eraser leaves the photo alone, deleting the layer deletes its photo, a short message when storage refuses, and the
// layer list fits a 390 px phone. The flattened PDF export is checked too.
// Run: npm run build && npx vite preview --port 4176 --host 127.0.0.1 & APP_URL=http://127.0.0.1:4176/ node tests/browser/procreate-layers.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const picture = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#f4efe4' } }).png().toBuffer();
// 5000 x 2500 and red: kept at 4096 x 2048 (picture-quality.mjs: 2048 px on a 4 GB phone), and on the 800 x 500 page it is as wide as the page, 80% of its height, centred.
const photo = await sharp({ create: { width: 5000, height: 2500, channels: 3, background: '#ff0000' } }).png().toBuffer();
const near = (actual, expected, what, within = 0.02) => assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual} (expected about ${expected})`);
const close = (pixel, expected, what, within = 24) => assert.ok(pixel.every((v, i) => Math.abs(v - expected[i]) <= within), `${what}: rgb(${pixel}) (expected about rgb(${expected}))`);

async function open(page) {
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: picture });
  await page.locator('svg.drawing-layer').first().waitFor();
  await page.getByRole('button', { name: 'Draw', exact: true }).first().click();
  { const layersButton = page.getByRole('button', { name: 'Layers', exact: true }); if ((page.viewportSize()?.width ?? 0) >= 761 && (await layersButton.getAttribute('aria-expanded')) === 'false') await layersButton.click(); } // the layer list opens from its button (closed at first, like Procreate)
}
async function draw(page, from, to) {
  await page.evaluate(() => document.querySelector('svg.drawing-layer').scrollIntoView({ block: 'center' })); // under the tools
  const box = await page.locator('svg.drawing-layer').first().boundingBox();
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width * (from[0] + (to[0] - from[0]) * i / 10), box.y + box.height * (from[1] + (to[1] - from[1]) * i / 10));
  await page.mouse.up();
  await page.waitForTimeout(200);
}
const photoRecords = (page) => page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pipreader-layer-photos'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  if (!db.objectStoreNames.contains('photos')) { db.close(); return []; }
  const all = await new Promise((resolve) => { const q = db.transaction('photos').objectStore('photos').getAll(); q.onsuccess = () => resolve(q.result); });
  db.close();
  const out = [];
  for (const blob of all) { const bitmap = await createImageBitmap(blob); out.push({ type: blob.type, bytes: blob.size, width: bitmap.width, height: bitmap.height }); bitmap.close(); }
  return out;
});
async function pixels(image) {
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => { const i = (Math.round(y) * info.width + Math.round(x)) * info.channels; return [data[i], data[i + 1], data[i + 2]]; };
  return { info, px, at: (fx, fy) => px(fx * (info.width - 1), fy * (info.height - 1)) };
}
async function exported(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return readFile(await download.path());
}
const exportPng = async (page) => pixels(await exported(page, 'Save page as PNG'));
// The flattened PDF is each page as one JPEG (ExportMarkedPage buildFlattenedPdf): the first image's bytes, decoded.
async function exportPdfPage(page) {
  const pdf = await exported(page, /Save PDF with drawings/);
  const start = pdf.indexOf('stream\n', pdf.indexOf('/Subtype /Image')) + 'stream\n'.length;
  return pixels(pdf.subarray(start, pdf.indexOf('\nendstream', start)));
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await context.newPage();
  await open(page);

  // A photo becomes a layer: on top, the one you are on, fitted inside the page, kept small.
  const picker = page.locator('.drawing-layers input[type=file]');
  assert.equal(await picker.getAttribute('accept'), 'image/*', 'the photo picker asks for pictures only');
  await page.getByRole('button', { name: 'Add photo' }).waitFor();
  await picker.setInputFiles({ name: 'beach.png', mimeType: 'image/png', buffer: photo });
  await page.locator('svg.drawing-layer image').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Draw on beach' }).getAttribute('aria-pressed'), 'true', 'the photo layer is the one you are on');
  const fit = await page.evaluate(() => {
    const svg = document.querySelector('svg.drawing-layer').getBoundingClientRect();
    const im = document.querySelector('svg.drawing-layer image').getBoundingClientRect();
    return { x: (im.left - svg.left) / svg.width, y: (im.top - svg.top) / svg.height, w: im.width / svg.width, h: im.height / svg.height };
  });
  near(fit.x, 0, 'photo left'); near(fit.w, 1, 'photo width'); near(fit.y, 0.1, 'photo top'); near(fit.h, 0.8, 'photo height');
  const stored = await photoRecords(page);
  assert.equal(stored.length, 1, 'the photo is kept on the device');
  assert.deepEqual([stored[0].width, stored[0].height], [4096, 2048], 'at most 4096 px on its long side');
  assert.match(stored[0].type, /^image\/(webp|jpeg)$/, 'compressed');
  console.log(`photo kept as ${stored[0].type}, ${stored[0].width}x${stored[0].height}, ${Math.round(stored[0].bytes / 1024)} KB (from a ${Math.round(photo.length / 1024)} KB PNG)`);
  assert.equal((await page.evaluate(() => localStorage.getItem('pipreader.layersByDocument'))).includes('data:'), false, 'no picture data in the layer list');

  // Its opacity, the Background colour, and a stroke on Layer 1 under it.
  await page.getByRole('slider', { name: 'beach opacity' }).fill('50');
  assert.equal(await page.locator('svg.drawing-layer g.layer:has(image)').getAttribute('opacity'), '0.5', 'the photo layer at 50% on screen');
  await page.getByRole('button', { name: 'Background colour' }).click();
  await page.getByLabel('Pick the Background colour').fill('#0000ff');
  assert.equal(await page.locator('svg.drawing-layer rect.layer-background').getAttribute('fill'), '#0000ff', 'the Background colour on screen');
  await page.getByRole('button', { name: 'Draw on Layer 1' }).click();
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await page.getByRole('slider', { name: 'Brush opacity' }).fill('100');
  await draw(page, [0.15, 0.35], [0.45, 0.35]);
  const strokes = () => page.locator('svg.drawing-layer g[data-tool]').count();
  assert.equal(await strokes(), 1, 'a stroke on Layer 1');
  assert.equal(await page.locator('svg.drawing-layer g.layer:not(:has(image)) g[data-tool]').count(), 1, 'drawn on Layer 1, under the photo');

  // Hide and show the photo layer.
  await page.getByRole('button', { name: 'Hide beach' }).click();
  assert.equal(await page.locator('svg.drawing-layer image').count(), 0, 'hiding the photo layer hides the photo');
  await page.getByRole('button', { name: 'Show beach' }).click();
  assert.equal(await page.locator('svg.drawing-layer image').count(), 1, 'showing it brings it back');

  // Reload: everything is kept.
  await page.waitForTimeout(400);
  await page.reload();
  await page.locator('.file-list .file-open', { hasText: 'art.png' }).click();
  await page.locator('svg.drawing-layer').first().waitFor();
  await page.getByRole('button', { name: 'Draw', exact: true }).first().click();
  { const layersButton = page.getByRole('button', { name: 'Layers', exact: true }); if ((page.viewportSize()?.width ?? 0) >= 761 && (await layersButton.getAttribute('aria-expanded')) === 'false') await layersButton.click(); } // the layer list opens from its button (closed at first, like Procreate)
  await page.getByRole('button', { name: 'Draw on beach' }).waitFor();
  await page.locator('svg.drawing-layer image').waitFor();
  assert.match(await page.locator('svg.drawing-layer image').getAttribute('href'), /^blob:/, 'the photo comes back from the device');
  assert.equal(await page.locator('svg.drawing-layer g.layer:has(image)').getAttribute('opacity'), '0.5', 'its opacity is kept');
  assert.equal(await page.getByRole('slider', { name: 'beach opacity' }).inputValue(), '50');
  assert.equal(await page.locator('svg.drawing-layer rect.layer-background').getAttribute('fill'), '#0000ff', 'the Background colour is kept');
  assert.equal(await strokes(), 1, 'the stroke is kept');

  // Export: Background over the page, Layer 1's stroke, then the photo at 50% over both.
  const mark = await page.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('pipreader.drawingsByDocument') || '{}');
    const stroke = Object.values(all).flat()[0];
    return stroke.points[Math.floor(stroke.points.length / 2)];
  });
  let png = await exportPng(page);
  const scale = png.info.width / 800;
  close(png.at(0.5, 0.04), [0, 0, 255], 'export: the Background colour covers the page outside the photo');
  close(png.at(0.8, 0.7), [128, 0, 128], 'export: the photo at 50% over the Background');
  close(png.px(mark.x * scale, mark.y * scale), [139, 21, 19], 'export: the stroke under the photo at 50%', 30);
  const pdf = await exportPdfPage(page);
  close(pdf.at(0.5, 0.04), [0, 0, 255], 'PDF export: the Background colour', 30);
  close(pdf.at(0.8, 0.7), [128, 0, 128], 'PDF export: the photo at 50% over the Background', 30);
  close(pdf.px(mark.x * scale, mark.y * scale), [139, 21, 19], 'PDF export: the stroke under the photo at 50%', 36);

  // The Background hides and shows like any layer.
  await page.getByRole('button', { name: 'Hide Background' }).click();
  assert.equal(await page.locator('svg.drawing-layer rect.layer-background').count(), 0, 'hiding the Background');
  await page.getByRole('button', { name: 'Show Background' }).click();
  assert.equal(await page.locator('svg.drawing-layer rect.layer-background').count(), 1, 'showing it again');

  // A fill on Layer 1 covers the Background; with the photo hidden, the export shows the fill and the stroke only.
  await page.getByRole('button', { name: 'Fill Layer 1' }).click();
  await page.getByLabel('Pick the Layer 1 fill colour').fill('#00ff00');
  assert.equal(await page.locator('svg.drawing-layer rect.layer-fill').getAttribute('fill'), '#00ff00', 'the fill on screen');
  await page.getByRole('button', { name: 'Hide beach' }).click();
  png = await exportPng(page);
  close(png.at(0.5, 0.04), [0, 255, 0], 'export: the fill over the Background');
  close(png.at(0.8, 0.7), [0, 255, 0], 'export: a hidden photo is not exported');
  close(png.px(mark.x * scale, mark.y * scale), [23, 42, 38], 'export: the stroke over its fill', 30);
  await page.getByRole('button', { name: 'Fill Layer 1' }).click();
  assert.equal(await page.locator('svg.drawing-layer rect.layer-fill').count(), 0, 'the fill off again');

  // The eraser on the photo layer erases strokes only: the photo stays, and Layer 1's stroke too.
  await page.getByRole('button', { name: 'Draw on beach' }).click();
  await page.getByRole('button', { name: 'Eraser', exact: true }).click();
  await draw(page, [0.1, 0.35], [0.9, 0.5]);
  assert.equal(await page.locator('svg.drawing-layer image').count(), 1, 'the eraser leaves the photo');
  assert.equal(await strokes(), 1, 'and the stroke on another layer');

  // Deleting the photo layer deletes the stored photo too.
  await page.getByRole('button', { name: 'Delete beach' }).click();
  await page.getByRole('button', { name: 'Delete layer', exact: true }).click(); // asked in the Layers panel, not the browser's box
  await page.waitForTimeout(300);
  assert.equal(await page.locator('svg.drawing-layer image').count(), 0);
  assert.equal((await photoRecords(page)).length, 0, 'its stored photo is deleted');

  // Storage refuses: a short message, and no empty layer.
  await page.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; });
  await picker.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: photo });
  await page.getByRole('alert').filter({ hasText: /room/i }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Draw on big' }).count(), 0, 'no layer without its photo');
  await context.close();

  // A phone, 390 px wide: the layer list fits, nothing slides sideways.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await phone.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const p2 = await phone.newPage();
  await open(p2);
  // Draw open on a phone leaves room to draw: the layer list waits behind a Layers button (like Procreate), and the
  // two save buttons share one row (review, 30 Nov 2026: the tools filled the screen and the page started at 700 px).
  const pageTop = await p2.evaluate(() => Math.round(document.querySelector('.pdf-stage').getBoundingClientRect().top));
  assert.ok(pageTop < 844 * 0.6, `phone: with Draw open the page starts high enough to draw on (${pageTop}px)`);
  const layersButton = p2.getByRole('button', { name: 'Layers', exact: true });
  assert.equal(await layersButton.getAttribute('aria-expanded'), 'false', 'phone: the layer list starts closed');
  await layersButton.click();
  await p2.locator('.drawing-layers input[type=file]').setInputFiles({ name: 'beach.png', mimeType: 'image/png', buffer: photo });
  await p2.getByRole('button', { name: 'Background colour' }).click();
  await p2.getByRole('button', { name: 'Fill Layer 1' }).click();
  await p2.locator('svg.drawing-layer image').waitFor();
  const layout = await p2.evaluate(() => ({
    pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    rows: [...document.querySelectorAll('.drawing-layers li')].map((li) => ({ fits: li.scrollWidth <= li.clientWidth + 1, right: li.getBoundingClientRect().right })),
    controls: [...document.querySelectorAll('.drawing-layers button, .drawing-layers input:not([type=file])')].filter((el) => el.getBoundingClientRect().width).map((el) => el.getBoundingClientRect().right),
  }));
  assert.equal(layout.pageScrolls, false, 'phone: the page never slides sideways');
  assert.equal(layout.rows.length, 3, 'phone: the photo layer, Layer 1 and the Background');
  assert.ok(layout.rows.every((r) => r.fits && r.right <= 390), `phone: every layer row fits (${JSON.stringify(layout.rows)})`);
  assert.ok(layout.controls.every((right) => right <= 390), 'phone: every layer control is on screen');
  await phone.close();
  console.log('PASS: Procreate layers: a photo layer (4096 px, fitted), opacity, Background colour, fill, hide and show, kept after a reload, in the PNG and PDF exports in order, the eraser leaves photos, delete, storage full, phone width.');
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
