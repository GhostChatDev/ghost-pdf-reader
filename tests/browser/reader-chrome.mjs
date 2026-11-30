// Real-browser check (Chromium via Playwright): the reader looks like the owner's mockups (30 Nov 2026). On a phone the
// page starts right under one charcoal bar ("PIPReader | name", the page pill, Ask Pip), the tools sit in a dock at the
// bottom (Pages, Search, Draw, Listen), drawing tools show only while drawing, and Bookmark / Save notes / Print / Full
// screen are under More. On a desktop it's one charcoal row and one slim row of page tools. Home (in the ☰ library) goes back
// and keeps the document. Run: npm run build && npx vite preview --port 4173 & node tests/browser/reader-chrome.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
function onePagePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const s = 'BT /F1 24 Tf 60 760 Td (Foundations of Reading) Tj ET';
  objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const visible = (page, name) => page.getByRole('button', { name, exact: true }).isVisible();
// Home is in the library (the ☰ at the top left, like Claude's chat list) since 30 Nov 2026; the ✕ is gone.
async function goHome(page) {
  const library = page.locator('aside.library');
  if (!(await library.isVisible())) await page.locator('.reader-bar, .topbar').getByRole('button', { name: 'Library' }).filter({ visible: true }).first().click();
  await library.getByRole('button', { name: 'Home' }).click();
}
const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } })) {
    const phone = name === 'phone';
    const context = await browser.newContext({ viewport, hasTouch: phone });
    await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    const page = await context.newPage();
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Foundations.pdf', mimeType: 'application/pdf', buffer: onePagePdf() });
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.waitForTimeout(800);
    const m = await page.evaluate(() => ({ top: Math.round(document.querySelector('.pdf-stage canvas').getBoundingClientRect().top), sw: document.documentElement.scrollWidth, w: innerWidth }));
    const most = phone ? 200 : 280;
    if (m.top > most) failures.push(`${name}: the page starts ${m.top} px down (at most ${most}): the tools bury it`);
    if (m.sw > m.w) failures.push(`${name}: the page slides sideways (${m.sw} > ${m.w})`);
    const title = await page.locator('.reader-name').textContent();
    if (!/PIPReader/.test(title ?? '') || !/Foundations\.pdf/.test(title ?? '')) failures.push(`${name}: the bar should say "PIPReader | Foundations.pdf" (${title})`);
    if (await visible(page, 'Pen')) failures.push(`${name}: drawing tools show before Draw`);
    if (phone) {
      if (await page.locator('.topbar').isVisible()) failures.push('phone: the PIPREADER header still takes room while reading');
      for (const tool of ['Pages', 'Search', 'Draw', 'Read aloud']) if (!(await page.locator('.reader-dock').getByRole('button', { name: tool, exact: true }).isVisible())) failures.push(`phone: no ${tool} in the dock`);
      if (await visible(page, 'Save notes')) failures.push('phone: Save notes should be under More');
      await page.getByRole('button', { name: 'More reader actions' }).click();
      for (const action of ['Save notes', '☆ Bookmark', 'Print', 'Full screen']) if (!(await visible(page, action))) failures.push(`phone: More has no ${action}`);
      await page.getByRole('button', { name: 'More reader actions' }).click();
      await page.locator('.reader-dock').getByRole('button', { name: 'Draw', exact: true }).click();
    } else {
      if (await page.locator('.reader-dock').isVisible()) failures.push('desktop: the phone dock shows');
      for (const action of ['Ask Pip', 'Read aloud', '☆ Bookmark', 'Save notes', 'Full screen']) if (!(await visible(page, action))) failures.push(`desktop: no ${action} in the bar`);
      await page.getByRole('button', { name: 'Draw', exact: true }).click();
    }
    if (!(await visible(page, 'Pen'))) failures.push(`${name}: Draw doesn't show the drawing tools`);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
    await goHome(page);
    await page.getByRole('heading', { name: 'Ask your PDF anything.' }).waitFor();
    if (!(await page.locator('.library').getByText('Foundations.pdf').count())) failures.push(`${name}: going home lost the document`);
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('reader: the page right under one bar, tools in a dock on phones, Draw and More fold away, Home keeps the document');
