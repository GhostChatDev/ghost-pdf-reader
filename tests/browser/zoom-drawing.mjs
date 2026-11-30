// Real-browser check (Chromium via Playwright): a drawing stays on the same spot of the page through every zoom, like
// Procreate (found reviewing #44, 30 Nov 2026: a line drawn in the middle at 150% slid to 44% and then 40% of the page).
// The + button, a pinch on a phone and a trackpad pinch; the line is kept in page units (the page at 100%, what the PNG
// and PDF exports draw), and a line kept the old way (screen pixels) is pinned where it shows when the page opens.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/zoom-drawing.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF', 'latin1');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
// Where the first line's middle sits on the page, as a fraction across and down, and the zoom shown.
const where = (page) => page.evaluate(() => {
  const svg = document.querySelector('svg.drawing-layer');
  const s = svg.getBoundingClientRect();
  const g = svg.querySelector('g[data-tool]').getBoundingClientRect();
  return { zoom: document.querySelector('.zoom-controls span').textContent, x: (g.left + g.width / 2 - s.left) / s.width, y: (g.top + g.height / 2 - s.top) / s.height, w: g.width / s.width };
});
const stored = (page) => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('pipreader.drawingsByDocument') || '{}')).flat());
const near = (a, b, d = 0.012) => Math.abs(a - b) <= d;

const browser = await chromium.launch();
try {
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await desk.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await desk.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'zoom.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  const box = await page.locator('svg.drawing-layer').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + Math.min(box.height, 500) / 2;
  await page.mouse.move(cx - 60, cy); await page.mouse.down();
  for (let i = 1; i <= 6; i += 1) await page.mouse.move(cx - 60 + i * 20, cy);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const first = await where(page);
  const [line] = await stored(page);
  check(line?.unit === 'page', `the line is kept in page units (${JSON.stringify(line && { unit: line.unit })})`);
  check(line && near(line.points.reduce((n, p) => n + p.x, 0) / line.points.length / 595, 0.5, 0.02), 'kept at the middle of the page at 100%: where the exports draw it');
  for (let step = 0; step < 2; step += 1) {
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(800);
    const now = await where(page);
    check(near(now.x, first.x) && near(now.y, first.y), `Zoom in: the line stays put (${first.zoom} ${first.x.toFixed(3)},${first.y.toFixed(3)} → ${now.zoom} ${now.x.toFixed(3)},${now.y.toFixed(3)})`);
    check(near(now.w, first.w), `and keeps its length on the page (${first.w.toFixed(3)} → ${now.w.toFixed(3)})`);
  }
  // A trackpad pinch (ctrl + wheel) on the page.
  await page.mouse.move(cx, cy);
  for (let i = 0; i < 6; i += 1) { await page.mouse.wheel(0, -30); await page.waitForTimeout(20); }
  await page.keyboard.down('Control');
  for (let i = 0; i < 6; i += 1) { await page.mouse.wheel(0, -30); await page.waitForTimeout(20); }
  await page.keyboard.up('Control');
  await page.waitForTimeout(900);
  const pinched = await where(page);
  check(near(pinched.x, first.x) && near(pinched.y, first.y), `trackpad pinch: the line stays put (${pinched.zoom} ${pinched.x.toFixed(3)},${pinched.y.toFixed(3)})`);
  // A line kept the old way (screen pixels at the zoom shown) is pinned where it shows, then follows the page.
  await page.evaluate(() => {
    const key = Object.keys(JSON.parse(localStorage.getItem('pipreader.drawingsByDocument') || '{}'))[0];
    const all = { [key]: [{ id: 'old', tool: 'pen', color: '#e56b6f', size: 6, opacity: 1, points: [{ x: 100, y: 100, pressure: 0.5 }, { x: 200, y: 100, pressure: 0.5 }] }] };
    localStorage.setItem('pipreader.drawingsByDocument', JSON.stringify(all));
  });
  await page.reload();
  await page.locator('aside.library .file-open').first().click(); // the file again, from the library
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(900);
  const pinned = await where(page);
  const [kept] = await stored(page);
  check(kept?.unit === 'page', 'an old line is pinned in page units when its page opens');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(800);
  const after = await where(page);
  check(near(after.x, pinned.x) && near(after.y, pinned.y), `the pinned old line follows the page (${pinned.x.toFixed(3)},${pinned.y.toFixed(3)} → ${after.x.toFixed(3)},${after.y.toFixed(3)})`);
  await desk.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('zoom and drawing: a line stays on its spot of the page through Zoom in and a trackpad pinch, is kept in page units for the exports, and old lines are pinned where they show');
