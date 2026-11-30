// Real-browser check (Chromium via Playwright): Procreate-style zoom. Two fingers spread on a phone: the page scales live
// (a transform, nothing redrawn), then is drawn sharp at the new zoom; a quick pinch in fits it back; pinching while
// drawing zooms and leaves no mark; a trackpad pinch (ctrl + wheel) on a desktop zooms the page, not the browser.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/pinch-zoom.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
function onePagePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const s = 'BT /F1 24 Tf 60 760 Td (Zoom me like Procreate) Tj ET';
  objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const zoomOf = (page) => page.evaluate(() => Number(document.querySelector('.zoom-controls span').textContent.replace('%', '')));
// Two fingers on the page: from `from` to `to` (each a pair of x positions on one line), in `steps` moves of `ms`.
function pinch(page, from, to, { steps = 6, ms = 30 } = {}) {
  return page.evaluate(async ({ from, to, steps, ms }) => {
    const stage = document.querySelector('.pdf-stage');
    stage.scrollIntoView({ block: 'start' }); // the fingers go on the page, wherever the tools put it
    await new Promise((r) => setTimeout(r, 100));
    const y = Math.round(Math.max(0, stage.getBoundingClientRect().top) + 120);
    const target = document.elementFromPoint((from[0] + from[1]) / 2, y) || stage;
    if (!stage.contains(target)) throw new Error(`the fingers would land on ${target.className || target.tagName}, not the page`);
    const touches = (xs) => xs.map((x, i) => new Touch({ identifier: i + 1, target, clientX: x, clientY: y }));
    const fire = (type, list) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: list }));
    const seen = { transform: 'none', canvasWidth: document.querySelector('.pdf-stage canvas').width, redrawn: false };
    fire('touchstart', touches(from));
    for (let i = 1; i <= steps; i += 1) {
      await new Promise((r) => setTimeout(r, ms));
      fire('touchmove', touches(from.map((x, k) => x + ((to[k] - x) * i) / steps)));
      if (i === steps - 1) { seen.transform = getComputedStyle(stage).transform; seen.redrawn = document.querySelector('.pdf-stage canvas').width !== seen.canvasWidth; }
    }
    fire('touchend', []);
    return seen;
  }, { from, to, steps, ms });
}

const browser = await chromium.launch();
const failures = [];
try {
  // Phone: pinch out, quick pinch in, pinch while drawing.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await phone.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await phone.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'zoom.pdf', mimeType: 'application/pdf', buffer: onePagePdf() });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(1200);
  const fitted = await zoomOf(page);
  const live = await pinch(page, [150, 240], [100, 290], { ms: 120 });
  if (live.transform === 'none') failures.push('phone: the page does not scale live while pinching');
  if (live.redrawn) failures.push('phone: the page is redrawn on every move (it judders); it should scale live and redraw once at the end');
  await page.waitForTimeout(1000);
  const bigger = await zoomOf(page);
  if (!(bigger > fitted * 1.6)) failures.push(`phone: two fingers spreading about 2x should zoom in (${fitted}% -> ${bigger}%)`);
  if ((await page.evaluate(() => getComputedStyle(document.querySelector('.pdf-stage')).transform)) !== 'none') failures.push('phone: the live transform stays after the sharp redraw');
  await pinch(page, [100, 290], [175, 215], { steps: 4, ms: 25 });
  await page.waitForTimeout(1000);
  const back = await zoomOf(page);
  if (Math.abs(back - fitted) > 1) failures.push(`phone: a quick pinch in should fit the page again (${fitted}% fitted, ${back}% after)`);
  await page.locator('.reader-dock').getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await pinch(page, [150, 240], [110, 280], { ms: 120 });
  await page.waitForTimeout(1000);
  const strokes = await page.locator('svg.drawing-layer path').count();
  if (strokes) failures.push(`phone: pinching while drawing left ${strokes} mark(s)`);
  if (!((await zoomOf(page)) > back)) failures.push('phone: pinching while drawing should zoom too');
  await phone.close();

  // Desktop: a trackpad pinch is ctrl + wheel.
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await desk.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const d = await desk.newPage();
  await d.goto(BASE);
  await d.locator('input[type=file]').first().setInputFiles({ name: 'zoom.pdf', mimeType: 'application/pdf', buffer: onePagePdf() });
  await d.locator('.pdf-stage canvas').first().waitFor();
  await d.waitForTimeout(1200);
  const start = await zoomOf(d);
  const prevented = await d.evaluate(async () => {
    const stage = document.querySelector('.pdf-stage');
    const box = stage.getBoundingClientRect();
    let all = true;
    for (let i = 0; i < 8; i += 1) {
      const e = new WheelEvent('wheel', { ctrlKey: true, deltaY: 30, clientX: box.left + 200, clientY: box.top + 200, bubbles: true, cancelable: true });
      stage.dispatchEvent(e);
      all = all && e.defaultPrevented;
      await new Promise((r) => setTimeout(r, 16));
    }
    return all;
  });
  await d.waitForTimeout(800);
  const smaller = await zoomOf(d);
  if (!prevented) failures.push('desktop: a trackpad pinch must not zoom the whole browser page');
  if (!(smaller < start - 10)) failures.push(`desktop: a trackpad pinch in should zoom the page out (${start}% -> ${smaller}%)`);
  await desk.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('zoom: live pinch, sharp at the end, quick pinch to fit, pinch while drawing leaves no mark, trackpad pinch');
