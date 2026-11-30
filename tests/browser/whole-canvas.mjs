// Real-browser check (Chromium via Playwright): the whole reading area is the canvas (the owner, 30 Nov 2026, with a
// phone screenshot of a Ghost Media picture: "make this whole screen able to edit or zoom"). The picture sits in the
// middle of the area between the bar and the dock, its own box never scrolls (no stray scrollbars), and two fingers
// anywhere in the area, even on the empty space around the picture, zoom it, like Procreate.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/whole-canvas.mjs
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const picture = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#e8d9cc' } }).png().toBuffer();
const zoomOf = (page) => page.evaluate(() => Number(document.querySelector('.zoom-controls span').textContent.replace('%', '')));

const browser = await chromium.launch();
const failures = [];
try {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await context.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'ghost-media-picture.png', mimeType: 'image/png', buffer: picture });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(1500);
  const m = await page.evaluate(() => {
    const r = (q) => document.querySelector(q).getBoundingClientRect();
    const stage = document.querySelector('.pdf-stage');
    const canvas = r('.pdf-stage canvas'), layout = r('.pdf-layout'), dock = r('.reader-dock');
    return {
      // A box with scrollbars: it may scroll (overflow auto/scroll) and has more inside than shows.
      scrolls: /(auto|scroll)/.test(getComputedStyle(stage).overflowX + getComputedStyle(stage).overflowY) && (stage.scrollWidth > stage.clientWidth + 1 || stage.scrollHeight > stage.clientHeight + 1),
      left: Math.round(canvas.left), right: Math.round(innerWidth - canvas.right),
      above: Math.round(canvas.top - layout.top), below: Math.round(Math.min(layout.bottom, dock.top) - canvas.bottom),
      layoutBottom: Math.round(layout.bottom), dockTop: Math.round(dock.top),
    };
  });
  if (m.scrolls) failures.push('the picture\'s own box scrolls (stray scrollbars)');
  if (Math.abs(m.left - m.right) > 2) failures.push(`the picture is not centred across (${m.left} px left, ${m.right} px right)`);
  if (m.layoutBottom < m.dockTop - 4) failures.push(`the reading area stops ${m.dockTop - m.layoutBottom} px above the dock: the space below is dead`);
  if (Math.abs(m.above - m.below) > 40) failures.push(`the picture is not in the middle of the area (${m.above} px above, ${m.below} px below)`);
  const before = await zoomOf(page);
  // Two fingers on the empty space under the picture.
  await page.evaluate(async () => {
    const canvas = document.querySelector('.pdf-stage canvas').getBoundingClientRect();
    const dock = document.querySelector('.reader-dock').getBoundingClientRect();
    const y = Math.round((canvas.bottom + dock.top) / 2);
    const target = document.elementFromPoint(206, y);
    if (!target || document.querySelector('.pdf-stage').contains(target)) throw new Error('the fingers should be off the picture');
    const touches = (xs) => xs.map((x, i) => new Touch({ identifier: i + 1, target, clientX: x, clientY: y }));
    const fire = (type, list) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: list }));
    fire('touchstart', touches([160, 250]));
    for (let i = 1; i <= 6; i += 1) { await new Promise((r) => setTimeout(r, 120)); fire('touchmove', touches([160 - i * 10, 250 + i * 10])); }
    fire('touchend', []);
  });
  await page.waitForTimeout(1000);
  const after = await zoomOf(page);
  if (!(after > before * 1.4)) failures.push(`two fingers on the empty space should zoom the picture (${before}% -> ${after}%)`);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await context.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('canvas: the picture in the middle, no stray scrollbars, two fingers anywhere in the area zoom it');
