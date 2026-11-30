// Real-browser check (Chromium via Playwright): 4 GB phones (the owner, 30 Nov 2026: "optimize it for 4gb devices").
// In the continuous view, only the pages near the screen are drawn (a 300-page book used to draw all 300 at once);
// scrolling down draws the pages you reach, and the page numbers stay in order.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/continuous-memory.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
function pdf(n) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`];
  for (let i = 0; i < n; i += 1) {
    const s = `BT /F1 24 Tf 60 760 Td (Page ${i + 1}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + n * 2} 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const browser = await chromium.launch();
const failures = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await context.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'book.pdf', mimeType: 'application/pdf', buffer: pdf(40) });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.getByRole('button', { name: 'View: single' }).click(); // single → continuous
  await page.locator('.continuous-scroll').waitFor();
  await page.waitForTimeout(1500);
  const drawn = await page.locator('.continuous-scroll .pdf-stage canvas').count();
  if (drawn > 12) failures.push(`the continuous view drew ${drawn} of 40 pages at once (only the pages near the screen should be drawn)`);
  if (drawn < 1) failures.push('the continuous view drew no page');
  // Review, 30 Nov 2026: the page just below the visible ones is drawn before you reach it (the margin is measured in
  // the reader's own scroll box), and page 1 coming back on screen doesn't snap the zoom back to fit.
  const below = await page.evaluate(() => {
    const box = document.querySelector('.continuous-scroll').getBoundingClientRect();
    const firstHidden = [...document.querySelectorAll('.continuous-scroll [data-page]')].find((el) => el.getBoundingClientRect().top >= box.bottom);
    return firstHidden ? { page: firstHidden.getAttribute('data-page'), drawn: Boolean(firstHidden.querySelector('canvas')) } : null;
  });
  if (!below || !below.drawn) failures.push(`the page just below the screen should already be drawn (${JSON.stringify(below)})`);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(800);
  const zoomed = await page.evaluate(() => document.querySelector('.zoom-controls span').textContent);
  await page.evaluate(() => { document.querySelector('.continuous-scroll').scrollTop = 6000; });
  await page.waitForTimeout(900);
  await page.evaluate(() => { document.querySelector('.continuous-scroll').scrollTop = 0; });
  await page.waitForTimeout(1200);
  const back = await page.evaluate(() => document.querySelector('.zoom-controls span').textContent);
  if (back !== zoomed) failures.push(`page 1 coming back on screen changed the zoom (${zoomed} → ${back})`);
  await page.evaluate(() => { const s = document.querySelector('.continuous-scroll'); s.scrollTop = s.scrollHeight; });
  await page.waitForTimeout(1500);
  if (!(await page.locator('#pdf-page-40 .pdf-stage canvas').count())) failures.push('scrolling to the end should draw the last page');
  const order = await page.evaluate(() => [...document.querySelectorAll('.continuous-scroll [data-page]')].map((e) => Number(e.getAttribute('data-page'))));
  if (order.length !== 40 || order.some((p, i) => p !== i + 1)) failures.push('every page keeps its place in order');
  await context.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('continuous view: only pages near the screen are drawn, the end is drawn when reached, pages in order');
