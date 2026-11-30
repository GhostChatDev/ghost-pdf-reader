// Real-browser check (Chromium via Playwright): on a phone-sized screen the page never slides sideways. A PDF page
// wider than the screen scrolls inside the reader, not the whole page (the Android app showed the "Save notes" dialog
// cut off at the left, 29 Nov 2026: the grid's 1fr column let the PDF stretch the page to 622 px on a 412 px screen).
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/phone-width.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
// A one-page PDF a little wider than a phone screen at 100%.
function widePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const s = 'BT /F1 24 Tf 40 200 Td (A wide page) Tj ET';
  objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true });
await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
const page = await context.newPage();
try {
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'wide.pdf', mimeType: 'application/pdf', buffer: widePdf() });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(800);
  const reader = await page.evaluate(() => ({ width: innerWidth, page: document.documentElement.scrollWidth }));
  assert.ok(reader.page <= reader.width, `with a wide PDF open the page is ${reader.page} px wide on a ${reader.width} px screen`);
  // On a phone, Save notes is under More (the owner's mockups, 30 Nov 2026).
  await page.getByRole('button', { name: 'More reader actions' }).click();
  await page.getByRole('button', { name: 'Save notes' }).click();
  await page.waitForTimeout(500);
  const dialog = await page.evaluate(() => ({ scrollX, page: document.documentElement.scrollWidth, width: innerWidth }));
  assert.equal(dialog.scrollX, 0, 'opening Save notes must not slide the page sideways');
  assert.ok(dialog.page <= dialog.width);
  console.log('PASS: on a phone screen the page never slides sideways, with a wide PDF open or the Save notes dialog.');
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
