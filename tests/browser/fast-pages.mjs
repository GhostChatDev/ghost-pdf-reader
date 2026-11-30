// Real-browser check (Chromium via Playwright): turning pages faster than they draw (tapping Next quickly, or read aloud
// turning pages while the app was in the background) never shows "Cannot use the same canvas during multiple render()
// operations": the drawing of the page left behind is cancelled (found while testing the apps' read aloud, 30 Nov 2026).
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/fast-pages.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
function pdf(n) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`];
  for (let i = 0; i < n; i += 1) {
    const lines = Array.from({ length: 40 }, (_, j) => `BT /F1 12 Tf 40 ${800 - j * 18} Td (Page ${i + 1} line ${j + 1} with some words to draw) Tj ET`).join('\n');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + n * 2} 0 R >> >> >>`, `<< /Length ${lines.length} >>\nstream\n${lines}\nendstream`);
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
  await page.locator('input[type=file]').first().setInputFiles({ name: 'six.pdf', mimeType: 'application/pdf', buffer: pdf(6) });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(600);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 }); // a slow phone: drawing takes longer than a tap
  // Five taps 40 ms apart: each one a new page, far faster than a page draws on a slow phone.
  await page.evaluate(async () => { for (let i = 0; i < 5; i += 1) { document.querySelector('[aria-label="Next page (reader bar)"]').click(); await new Promise((r) => setTimeout(r, 40)); } });
  await page.waitForTimeout(4000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const status = await page.locator('.reader-status').allTextContents();
  if (status.length) failures.push(`turning pages quickly showed: ${status.join(' | ')}`);
  const badge = (await page.locator('.page-badge').first().textContent())?.trim();
  if (badge !== 'P. 6') failures.push(`expected to land on page 6 (${badge})`);
  await context.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('fast pages: turning pages faster than they draw never shows a canvas error, and lands on the right page');
