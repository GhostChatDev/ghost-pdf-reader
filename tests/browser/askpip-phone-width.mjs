// Real-browser check (Chromium via Playwright): Ask Pip fits the screen when the file name is long. The owner's phone,
// 1 Dec 2026: with "_OceanofPDF.com_Confidential_-_John_nolan.pdf" open, the Ask Pip panel was shifted left and cut off
// (at 412 px it ran from -24 to 388). The name must be shortened with "…" and the panel must span the screen exactly,
// on phones and on an iPad, in light and dark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/askpip-phone-width.mjs  (SHOT=dir saves pictures)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const NAME = '_OceanofPDF.com_Confidential_-_John_nolan.pdf';
// Review, 2 Dec 2026: a long link with no spaces in a question or answer ran out of its bubble and slid the chat sideways.
const LINK = 'https://www.example.com/a/long/path/without/any/spaces/that/a/student/might/paste/into/the/chat?id=1234567890';
function onePagePdf() {
  const s = 'BT /F1 18 Tf 60 760 Td (Chapter one.) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const SCREENS = { 'phone-412': { width: 412, height: 915 }, 'phone-390': { width: 390, height: 844 }, 'ipad': { width: 1024, height: 1366 } };
const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries(SCREENS)) {
    for (const theme of ['light', 'dark']) {
      const phone = name.startsWith('phone');
      const context = await browser.newContext({ viewport, hasTouch: true, isMobile: phone, deviceScaleFactor: 2 });
      await context.addInitScript((t) => { try { localStorage.setItem('pipreader.introSeen', '1'); sessionStorage.setItem('pipreader.theme', JSON.stringify(t)); } catch { /* ignore */ } }, theme);
      const page = await context.newPage();
      await page.route('**/api/ask-document', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ answer: `See ${LINK} (page 1).` }) }));
      await page.goto(BASE);
      await page.locator('input[type=file]').first().setInputFiles({ name: NAME, mimeType: 'application/pdf', buffer: onePagePdf() });
      await page.locator('.pdf-stage canvas').first().waitFor();
      await page.getByRole('button', { name: 'Ask Pip' }).first().click();
      await page.locator('.pip-chat').waitFor();
      await page.getByRole('checkbox', { name: /I agree to send document excerpts/ }).check();
      await page.getByRole('textbox', { name: 'Ask your PDF anything' }).fill(LINK);
      await page.getByRole('button', { name: 'Send' }).click();
      await page.locator('.ai-answer').waitFor();
      await page.waitForTimeout(500);
      const m = await page.evaluate(() => {
        const p = document.querySelector('.pip-chat').getBoundingClientRect();
        const doc = document.querySelector('.pip-chat-doc');
        return { left: Math.round(p.left), right: Math.round(p.right), scrollLeft: document.querySelector('.pip-chat-backdrop').scrollLeft, shortened: doc.scrollWidth > doc.clientWidth, docRight: Math.round(doc.getBoundingClientRect().right), listSlides: document.querySelector('.pip-chat-list').scrollWidth > document.querySelector('.pip-chat-list').clientWidth, spills: [...document.querySelectorAll('.chat-bubble p')].filter((el) => el.scrollWidth > el.clientWidth + 1).length };
      });
      const tag = `${name} ${theme}`;
      if (m.right !== viewport.width) failures.push(`${tag}: the panel should end at the screen's right edge ${viewport.width} (${JSON.stringify(m)})`);
      if (phone && m.left !== 0) failures.push(`${tag}: on a phone the panel should start at 0 (${JSON.stringify(m)})`);
      if (m.scrollLeft !== 0) failures.push(`${tag}: the panel slid sideways (${JSON.stringify(m)})`);
      if (m.docRight > m.right) failures.push(`${tag}: the file name runs past the panel (${JSON.stringify(m)})`);
      if (m.listSlides || m.spills) failures.push(`${tag}: a long link ran out of its bubble (${JSON.stringify(m)})`);
      if (phone && !m.shortened) failures.push(`${tag}: the long name should be shortened with "…" (${JSON.stringify(m)})`);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}-${theme}.png` });
      await context.close();
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('Ask Pip with a long file name: fits the screen on phones (412, 390) and iPad, light and dark; the name is shortened, and long links stay inside their bubbles');
