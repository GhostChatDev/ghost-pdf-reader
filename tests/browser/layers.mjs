// Real-browser check (Chromium via Playwright): drawing layers, Procreate-style (the owner, 29 Nov 2026: draw on a
// picture "with layers in and out"). Draw on Layer 1, add Layer 2 and draw on it, hide it (its stroke goes), show it
// again, reload (the layers are still there), delete Layer 2 (its stroke goes with it).
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/layers.mjs
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const picture = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#f4efe4' } }).png().toBuffer();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
const page = await context.newPage();
const strokes = () => page.evaluate(() => document.querySelectorAll('svg.drawing-layer g[data-tool]').length); // one group per stroke, inside its layer's group
async function draw(dx) {
  const box = await page.locator('svg.drawing-layer').first().boundingBox();
  await page.mouse.move(box.x + 60 + dx, box.y + 60);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 60 + dx + i * 12, box.y + 60 + i * 8);
  await page.mouse.up();
  await page.waitForTimeout(200);
}
try {
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: picture });
  await page.locator('svg.drawing-layer').first().waitFor();
  await page.getByRole('button', { name: 'Draw', exact: true }).click(); // the drawing tools show while drawing (30 Nov 2026)
  { const layersButton = page.getByRole('button', { name: 'Layers', exact: true }); if ((await layersButton.getAttribute('aria-expanded')) === 'false') await layersButton.click(); } // the layer list opens from its button (closed at first, like Procreate)
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await draw(0);
  assert.equal(await strokes(), 1, 'a stroke on Layer 1');
  await page.getByRole('button', { name: 'Add layer' }).click();
  assert.equal(await page.getByRole('button', { name: 'Draw on Layer 2' }).getAttribute('aria-pressed'), 'true', 'the new layer is the one you draw on');
  await draw(150);
  assert.equal(await strokes(), 2, 'a stroke on Layer 2');
  await page.getByRole('button', { name: 'Hide Layer 2' }).click();
  assert.equal(await strokes(), 1, 'hiding Layer 2 hides its stroke');
  await page.getByRole('button', { name: 'Show Layer 2' }).click();
  assert.equal(await strokes(), 2, 'showing it brings it back');
  await page.waitForTimeout(500);
  await page.reload();
  await page.locator('.file-list .file-open', { hasText: 'art.png' }).click();
  await page.locator('svg.drawing-layer').first().waitFor();
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  { const layersButton = page.getByRole('button', { name: 'Layers', exact: true }); if ((await layersButton.getAttribute('aria-expanded')) === 'false') await layersButton.click(); }
  await page.getByRole('button', { name: 'Draw on Layer 2' }).waitFor();
  assert.equal(await strokes(), 2, 'both layers and their strokes are still there after a reload');
  await page.getByRole('button', { name: 'Delete Layer 2' }).click();
  await page.getByRole('button', { name: 'Delete layer', exact: true }).click(); // asked in the Layers panel, not the browser's box
  await page.waitForTimeout(300);
  assert.equal(await strokes(), 1, 'deleting Layer 2 deletes its stroke');
  assert.equal(await page.getByRole('button', { name: 'Draw on Layer 2' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Delete Layer 1' }).isDisabled(), true, 'the last layer can never be deleted');
  console.log('PASS: layers: add, draw on the active one, hide and show, kept after a reload, delete with their strokes.');
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
