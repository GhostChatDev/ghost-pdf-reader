// Real-browser check (Chromium via Playwright): the home screen like the owner's mockups (30 Nov 2026). "Continue your
// reading journey" shows the book read last (its page, how far: a bar and "Page 2 of 3", "Last read: just now") with
// Continue Reading, and the other books with how far each is; it's kept after a reload (on the device).
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/home-cards.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
function pdf(pages) {
  const n = pages;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`];
  for (let i = 0; i < n; i += 1) {
    const s = `BT /F1 18 Tf 60 760 Td (Page ${i + 1} text) Tj ET`;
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

// Home is in the library (the ☰ at the top left, like Claude's chat list) since 30 Nov 2026; the ✕ is gone.
async function goHome(page) {
  const library = page.locator('aside.library');
  if (!(await library.isVisible())) await page.locator('.reader-bar, .topbar').getByRole('button', { name: 'Library' }).filter({ visible: true }).first().click();
  await library.getByRole('button', { name: 'Home' }).click();
}
const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } })) {
    const context = await browser.newContext({ viewport, hasTouch: name === 'phone' });
    await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    const page = await context.newPage();
    await page.goto(BASE);
    const input = page.locator('input[type=file]').first();
    await input.setInputFiles({ name: 'Atlas.pdf', mimeType: 'application/pdf', buffer: pdf(4) });
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.waitForTimeout(400);
    await input.setInputFiles({ name: 'Botany.pdf', mimeType: 'application/pdf', buffer: pdf(3) });
    await page.locator('.reader-name').filter({ hasText: 'Botany.pdf' }).waitFor();
    await page.getByRole('button', { name: 'Next page (reader bar)' }).click();
    await page.waitForTimeout(600);
    const check = async (when) => {
      const hero = page.locator('.journey-hero');
      await hero.waitFor();
      const title = (await hero.locator('h3').textContent())?.trim();
      if (title !== 'Botany.pdf') failures.push(`${name} ${when}: the card should show the book read last (${title})`);
      if (!/Page 2 of 3/.test((await hero.textContent()) ?? '')) failures.push(`${name} ${when}: the card should say Page 2 of 3`);
      const now = await hero.getByRole('progressbar').getAttribute('aria-valuenow');
      if (now !== '67') failures.push(`${name} ${when}: the bar should be at 67% (${now})`);
      if (!/Last read:\s*just now/.test((await hero.textContent()) ?? '')) failures.push(`${name} ${when}: the card should say when it was last read`);
      if (!(await page.locator('.journey-list').getByText('(25% complete)').count())) failures.push(`${name} ${when}: Atlas.pdf should be listed at 25% complete`);
    };
    await goHome(page);
    await check('after reading');
    await page.waitForTimeout(800); // the library keeps it on the device
    await page.reload();
    await page.waitForTimeout(1500);
    if (await page.locator('.reader-name').count()) await goHome(page);
    await check('after a reload');
    await page.getByRole('button', { name: 'Continue Reading' }).click();
    await page.locator('.reader-name').filter({ hasText: 'Botany.pdf' }).waitFor();
    await page.waitForTimeout(500);
    const badge = (await page.locator('.page-badge').first().textContent())?.trim();
    if (badge !== 'P. 2') failures.push(`${name}: Continue Reading should open Botany.pdf at page 2 (${badge})`);
    if (process.env.SHOT) { await goHome(page); await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT}-${name}.png`, fullPage: true }); }
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('home: continue reading the book read last (page, bar, when), the others with how far, kept after a reload');
