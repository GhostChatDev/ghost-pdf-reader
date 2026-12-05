// Real-browser check (Chromium via Playwright): page text selected across two pages copies BOTH pages' words (review
// of #82: Cmd/Ctrl+C kept only one page's part, the page where the finger or mouse let go). Continuous and two-page
// views, iPad and phone size, light and dark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/copy-across-pages.mjs   (SHOT=<folder> saves pictures)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT;
function pdf() { // two pages, words on each
  const one = 'BT /F1 20 Tf 60 760 Td (First page words) Tj ET', two = 'BT /F1 20 Tf 60 760 Td (Second page words) Tj ET';
  const page = (c) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents ${c} 0 R >>`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>', page(6), page(7),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${one.length} >>\nstream\n${one}\nendstream`, `<< /Length ${two.length} >>\nstream\n${two}\nendstream`];
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${out.length}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const browser = await chromium.launch();
try {
  for (const [device, viewport] of [['ipad', { width: 1024, height: 1366 }], ['phone', { width: 390, height: 844 }]]) {
    for (const theme of ['light', 'dark']) {
      for (const [view, clicks] of [['continuous', 1], ['two-page', 2]]) {
        const at = `${device} ${theme} ${view}`;
        const context = await browser.newContext({ viewport, hasTouch: device === 'phone' });
        await context.addInitScript((t) => { try { localStorage.setItem('pipreader.introSeen', '1'); sessionStorage.setItem('pipreader.theme', JSON.stringify(t)); } catch { /* ignore */ } }, theme);
        const page = await context.newPage();
        await page.goto(BASE);
        await page.locator('input[type=file]').first().setInputFiles({ name: 'Two.pdf', mimeType: 'application/pdf', buffer: pdf() });
        await page.locator('.pdf-text span').first().waitFor();
        for (let i = 0; i < clicks; i++) {
          if (device === 'phone') await page.locator('nav.reader-dock button', { hasText: 'Pages' }).click(); // phones: the page tools are a sheet
          await page.getByRole('button', { name: /^View: / }).filter({ visible: true }).first().click();
          if (device === 'phone') await page.locator('nav.reader-dock button', { hasText: 'Pages' }).click();
        }
        await page.waitForFunction(() => [...document.querySelectorAll('.pdf-text span')].some((s) => s.textContent?.includes('Second')), null, { timeout: 15000 });
        const copied = await page.evaluate(async () => {
          const spans = [...document.querySelectorAll('.pdf-text span')].filter((s) => s.textContent);
          const first = spans.find((s) => s.textContent.includes('First')), second = spans.find((s) => s.textContent.includes('Second'));
          const r = document.createRange(); r.setStart(first.firstChild, 6); r.setEnd(second.firstChild, 11);
          getSelection().removeAllRanges(); getSelection().addRange(r);
          second.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); // let go on page 2
          await new Promise((done) => setTimeout(done, 500));
          let got = null;
          const grab = (e) => { got = e.clipboardData.getData('text/plain') || `(browser's own) ${getSelection().toString()}`; };
          window.addEventListener('copy', grab);
          document.execCommand('copy');
          window.removeEventListener('copy', grab);
          return got;
        });
        if (SHOT) await page.screenshot({ path: `${SHOT}/${device}-${theme}-${view}.png` });
        assert.equal(copied, 'page words\nSecond page', `${at}: text selected across two pages copies both pages`);
        console.log(`ok ${at}: both pages' words copied`);
        await context.close();
      }
    }
  }
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message.split('\n').slice(0, 6).join(' | ') : error}`);
  process.exitCode = 1;
} finally { await browser.close(); }
