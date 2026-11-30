// Real-browser check (Chromium via Playwright): S Pen / Apple Pencil on the page. A pen line is drawn; crossing it with
// the side button held rubs it out (the tool is still the pen); after the pen, a finger drag leaves no mark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/s-pen.mjs
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const picture = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#f6efe2' } }).png().toBuffer();
// A line across the picture with one pointer: pen or finger, with the buttons it holds.
const line = (page, pointerType, y, buttons = 1) => page.evaluate(async ({ pointerType, y, buttons }) => {
  const svg = document.querySelector('svg.drawing-layer');
  const box = svg.getBoundingClientRect();
  const at = (f) => ({ clientX: box.left + box.width * f, clientY: box.top + box.height * y });
  const fire = (type, f, b) => svg.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: pointerType === 'pen' ? 7 : 8, pointerType, isPrimary: true, pressure: b ? 0.6 : 0, buttons: b, ...at(f) }));
  fire('pointerdown', 0.2, buttons);
  for (const f of [0.35, 0.5, 0.65, 0.8]) { await new Promise((r) => setTimeout(r, 16)); fire('pointermove', f, buttons); }
  fire('pointerup', 0.8, 0);
  await new Promise((r) => setTimeout(r, 100));
  return document.querySelectorAll('svg.drawing-layer g[data-tool]').length; // one group per stroke (a pressure line is many pieces)
}, { pointerType, y, buttons });

const browser = await chromium.launch();
const failures = [];
try {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await context.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: picture });
  await page.locator('svg.drawing-layer').first().waitFor();
  await page.locator('.reader-dock').getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  if ((await line(page, 'pen', 0.4)) !== 1) failures.push('the S Pen did not draw a line');
  const erased = await line(page, 'pen', 0.4, 2); // the side button held, over the same line
  if (erased !== 0) failures.push(`holding the side button should rub the line out (${erased} left)`);
  if ((await line(page, 'pen', 0.6)) !== 1) failures.push('after letting go of the button, the pen should draw again');
  if ((await line(page, 'touch', 0.3)) !== 1) failures.push('after the pen, a finger drag should leave no mark');
  await context.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('S Pen: draws, the side button erases, and a finger after the pen leaves no mark');
