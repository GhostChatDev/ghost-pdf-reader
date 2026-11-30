// Real-browser check (Chromium via Playwright): the PDF engine loads with the first PDF (PR #41). If that download fails
// (a bad connection, a new version going live), the browser keeps the failure until the page reloads, so PipReader
// says so plainly ("check your connection, then reload"), and the saved library is never shown as locked or offered for
// removal; after a reload the PDFs open (review, 30 Nov 2026).
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/pdf-engine-retry.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const ENGINE = /\/assets\/pdf-[^/]*\.js$/;
function onePagePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const s = 'BT /F1 24 Tf 60 760 Td (Keep me) Tj ET';
  objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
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
  // The offline worker would fetch past the block.
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await context.newPage();
  await page.goto(BASE);
  // A PDF saved in the library while all is well.
  await page.locator('input[type=file]').first().setInputFiles({ name: 'Saved.pdf', mimeType: 'application/pdf', buffer: onePagePdf() });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(800);
  // Next visit, the engine's download fails.
  await page.route(ENGINE, (route) => route.abort());
  await page.reload();
  await page.waitForTimeout(2500);
  const said = (await page.locator('[role=alert]').allTextContents()).join(' ');
  if (!/reload/i.test(said) || !/connection/i.test(said)) failures.push(`it should say to check the connection and reload (${said})`);
  if (/locked|password/i.test(said)) failures.push(`the saved PDF must not be called locked (${said})`);
  if (await page.getByRole('button', { name: /Remove Saved\.pdf/ }).count()) failures.push('the saved PDF must not be offered for removal');
  // Opening a new PDF meanwhile says the same, not "password".
  await page.locator('input[type=file]').first().setInputFiles({ name: 'New.pdf', mimeType: 'application/pdf', buffer: onePagePdf() });
  await page.waitForTimeout(1500);
  const again = (await page.locator('[role=alert]').allTextContents()).join(' ');
  if (/password/i.test(again)) failures.push(`a new PDF should not ask for a password (${again})`);
  // Back online: after a reload the saved PDF is still there and opens.
  await page.unroute(ENGINE);
  await page.reload();
  await page.waitForTimeout(2500);
  if (!(await page.locator('.file-list').getByText('Saved.pdf').count())) failures.push('the saved PDF should still be in the library after a reload');
  else {
    await page.locator('.file-list .file-open', { hasText: 'Saved.pdf' }).click();
    try { await page.locator('.pdf-stage canvas').first().waitFor({ timeout: 8000 }); } catch { failures.push('after a reload the saved PDF should open'); }
  }
  await context.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('PDF engine: a failed download says to reload, never calls the library locked, and the PDFs open after a reload');
