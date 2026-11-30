// Real-browser check (Chromium via Playwright): a file opens fitted to the screen it's on, phone, tablet or desktop,
// the way Canva opens a design (the owner, 29 Nov 2026: a 2000 px game screenshot opened at 100%, far bigger than the
// screen). A picture or a landscape page opens whole; a portrait page opens filling the width, ready to read.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/fit-the-file.mjs
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const screenshot = await sharp({ create: { width: 2000, height: 1140, channels: 3, background: '#3a2a5c' } }).png().toBuffer();
function portraitPdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const s = 'BT /F1 24 Tf 60 760 Td (A portrait page) Tj ET';
  objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const screens = { phone: { width: 390, height: 844 }, tablet: { width: 1024, height: 768 }, desktop: { width: 1440, height: 900 } };
const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries(screens)) {
    for (const file of [{ name: 'game.png', mimeType: 'image/png', buffer: screenshot, whole: true }, { name: 'guide.pdf', mimeType: 'application/pdf', buffer: portraitPdf(), whole: false }]) {
      const context = await browser.newContext({ viewport, hasTouch: name !== 'desktop' });
      await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
      const page = await context.newPage();
      await page.goto(BASE);
      await page.locator('input[type=file]').first().setInputFiles({ name: file.name, mimeType: file.mimeType, buffer: file.buffer });
      await page.locator('.pdf-stage canvas').first().waitFor();
      await page.waitForTimeout(1500); // first draw, then the fit
      const m = await page.evaluate(() => {
        const c = document.querySelector('.pdf-stage canvas').getBoundingClientRect();
        const area = document.querySelector('.pdf-page-wrap').getBoundingClientRect();
        return { w: Math.round(c.width), h: Math.round(c.height), areaW: Math.round(area.width), screenW: innerWidth, screenH: innerHeight, pageW: document.documentElement.scrollWidth };
      });
      const label = `${name} ${file.name}: page ${m.w}x${m.h} in a ${m.areaW} px wide reader on a ${m.screenW}x${m.screenH} screen`;
      if (m.w > m.areaW) failures.push(`${label}: wider than the reader`);
      if (m.pageW > m.screenW) failures.push(`${label}: the page slides sideways`);
      if (file.whole && m.h > m.screenH) failures.push(`${label}: a picture must open whole (taller than the screen)`);
      if (!file.whole && m.w < m.areaW * 0.6) failures.push(`${label}: a portrait page should fill most of the width to read`);
      console.log(label);
      await context.close();
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
  console.log('PASS: every file opens fitted to the screen: pictures whole, portrait pages to the width, on phone, tablet and desktop.');
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
