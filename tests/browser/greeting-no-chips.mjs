// Real-browser check (Chromium via Playwright): Pip's greeting gets no page chips. The owner, 1 Dec 2026: Pip should
// "greet warmly without page chips". An answer that names no page shows no "Page N · Tap to view" chip; an answer
// that names page 2 still shows only the Page 2 chip. Phone and iPad, light and dark. The AI's answer is a stand-in
// (Playwright answers /api/ask-document), so nothing is charged.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/greeting-no-chips.mjs  (SHOT=prefix saves pictures)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PAGES = ['Welcome to the guide.', 'Applications close on 3 March.', 'Contact the office for help.'];
function threePagePdf() {
  const n = PAGES.length;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${PAGES.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`];
  PAGES.forEach((text, i) => {
    const s = `BT /F1 18 Tf 60 760 Td (${text}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + n * 2} 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  });
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const GREETING = 'Hi! I’m Pip, your reading buddy. Ask me anything about this guide.';
const SCREENS = { phone: { width: 390, height: 844 }, ipad: { width: 1024, height: 1366 } };
const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries(SCREENS)) {
    for (const theme of ['light', 'dark']) {
      const tag = `${name} ${theme}`;
      const context = await browser.newContext({ viewport, hasTouch: true, isMobile: name === 'phone', deviceScaleFactor: 2 });
      await context.addInitScript((t) => { try { localStorage.setItem('pipreader.introSeen', '1'); sessionStorage.setItem('pipreader.theme', JSON.stringify(t)); } catch { /* ignore */ } }, theme);
      const page = await context.newPage();
      await page.route('**/api/ask-document', async (route) => {
        const body = JSON.parse(route.request().postData() || '{}');
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ answer: body.question === 'Hi' ? GREETING : 'Applications close on 3 March (page 2).' }) });
      });
      await page.goto(BASE);
      await page.locator('input[type=file]').first().setInputFiles({ name: 'Guide.pdf', mimeType: 'application/pdf', buffer: threePagePdf() });
      await page.locator('.pdf-stage canvas').first().waitFor();
      await page.getByRole('button', { name: 'Ask Pip' }).first().click();
      const chat = page.getByRole('dialog', { name: 'Your AI reading buddy' });
      await chat.waitFor();
      await chat.getByRole('checkbox', { name: /I agree to send document excerpts/ }).check();
      const box = chat.getByRole('textbox', { name: 'Ask your PDF anything' });
      await box.fill('Hi');
      await chat.getByRole('button', { name: 'Send' }).click();
      await chat.getByText(GREETING).waitFor();
      await page.waitForTimeout(300);
      const greetingChips = await chat.locator('.chat-bubble.from-pip').filter({ hasText: GREETING }).locator('.citation-chip').allTextContents();
      if (greetingChips.length) failures.push(`${tag}: the greeting names no page but shows chips: ${greetingChips.join(', ')}`);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}-${theme}.png` });
      await box.fill('When do applications close?');
      await chat.getByRole('button', { name: 'Send' }).click();
      await chat.getByText('Applications close on 3 March (page 2).').waitFor();
      const citedChips = await chat.locator('.chat-bubble.from-pip').filter({ hasText: '3 March (page 2)' }).locator('.citation-chip').allTextContents();
      if (citedChips.join('|') !== 'Page 2 · Tap to view') failures.push(`${tag}: the answer naming page 2 should show only the Page 2 chip (${citedChips.join(', ')})`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('Ask Pip: a greeting gets no page chips; an answer naming page 2 gets only Page 2 (phone, iPad, light, dark)');
