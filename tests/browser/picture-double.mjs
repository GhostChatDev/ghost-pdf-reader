// Real-browser check (Chromium via Playwright): a picture with a photo layer on it shows once, not twice (the owner's
// iPad screenshot, 1 Dec 2026: one copy cut off above the other). A wide picture is a short page; it is opened, the same
// picture is added as a photo layer, and the canvas, the drawing layer and the photo layer must share one top and one
// height. Before the fix the page box kept min-height:380px and the photo layer sat 28 px below the canvas picture on an
// iPad. iPad 1024x1366 and phone 390x844, light and dark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/picture-double.mjs   (SHOT=dir saves screenshots)
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT;
// A 2000x900 picture with a dark band across its top, so two copies would be easy to see.
const picture = await sharp({ create: { width: 2000, height: 900, channels: 3, background: '#f4efe4' } })
  .composite([{ input: await sharp({ create: { width: 2000, height: 120, channels: 3, background: '#1d3b36' } }).png().toBuffer(), top: 0, left: 0 }])
  .png().toBuffer();
const file = { name: 'wide.png', mimeType: 'image/png', buffer: picture };
const browser = await chromium.launch();
const failures = [];
try {
  for (const [device, viewport, dpr] of [['ipad', { width: 1024, height: 1366 }, 2], ['phone', { width: 390, height: 844 }, 3]]) for (const theme of ['light', 'dark']) {
    const key = `${device}-${theme}`;
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, isMobile: viewport.width < 700, hasTouch: true, colorScheme: theme });
    await context.addInitScript((t) => { try { localStorage.setItem('pipreader.introSeen', '1'); sessionStorage.setItem('pipreader.theme', JSON.stringify(t)); } catch { /* ignore */ } }, theme);
    const page = await context.newPage();
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles(file);
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.getByRole('button', { name: 'Draw', exact: true }).first().click();
    const layersButton = page.getByRole('button', { name: 'Layers', exact: true });
    if ((await layersButton.getAttribute('aria-expanded')) === 'false') await layersButton.click();
    await page.locator('.drawing-layers input[type=file]').setInputFiles(file);
    await page.locator('svg.drawing-layer image').waitFor();
    await page.waitForTimeout(800);
    const boxes = await page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), height: Math.round(r.height) }; };
      return { canvas: box(document.querySelector('.pdf-stage canvas')), drawing: box(document.querySelector('svg.drawing-layer')), photo: box(document.querySelector('svg.drawing-layer image')), stage: box(document.querySelector('.pdf-stage')), zoom: document.querySelector('.zoom-controls span')?.textContent };
    });
    if (SHOT) await page.locator('.pdf-stage').screenshot({ path: `${SHOT}-${key}.png` });
    const off = Math.abs(boxes.photo.top - boxes.canvas.top);
    console.log(`${key} (${boxes.zoom}): canvas ${boxes.canvas.top}/${boxes.canvas.height}, photo layer ${boxes.photo.top}/${boxes.photo.height}, drawing layer ${boxes.drawing.top}/${boxes.drawing.height}, page box ${boxes.stage.height} -> ${off} px apart`);
    try {
      assert.ok(off <= 1, `${key}: the photo layer is ${off} px below the canvas picture (shown twice)`);
      assert.ok(Math.abs(boxes.photo.height - boxes.canvas.height) <= 1, `${key}: the photo layer is ${boxes.photo.height} px tall, the canvas ${boxes.canvas.height} px`);
      assert.ok(Math.abs(boxes.drawing.height - boxes.canvas.height) <= 1, `${key}: the drawing layer is ${boxes.drawing.height} px tall, the page ${boxes.canvas.height} px`);
    } catch (error) { failures.push(error.message); }
    await context.close();
  }
  assert.deepEqual(failures, []);
  console.log('PASS: the picture shows once: canvas, drawing layer and photo layer share one top and height (iPad and phone, light and dark).');
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
