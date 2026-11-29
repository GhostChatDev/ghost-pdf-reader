// Browser checks for step 2: highlight text, add a sticky note, reload, see both; panel jump opens the note's page.
// Usage: node tests/browser/step2.mjs <base-url>
import { chromium } from 'playwright-core';

const base = process.argv[2] || 'http://localhost:4173/';
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); console.log(`${ok ? 'PASS' : 'FAIL'}: ${message}`); };

function makePdf(pages) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>'];
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pages.forEach((text, i) => {
    const stream = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const file = { name: 'annot.pdf', mimeType: 'application/pdf', buffer: makePdf(['Alpha page one text', 'Bravo page two text', 'Charlie page three text']) };

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const open = async () => {
    await page.goto(base);
    const start = page.getByRole('button', { name: 'Get Started' });
    if (await start.count()) await start.click();
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await page.locator('.pdf-text span').first().waitFor({ timeout: 20000 });
  };
  await open();

  // 1. Highlight text on page 1
  await page.evaluate(() => {
    const span = document.querySelector('.pdf-text span');
    const range = document.createRange();
    range.selectNodeContents(span);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.querySelector('.pdf-stage').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  const yellow = page.getByRole('button', { name: /^Highlight/ }).first();
  await yellow.waitFor();
  check(await yellow.isEnabled(), 'highlight colours turn on after selecting text');
  await yellow.click();
  const marks = page.locator('[data-testid="annotation-layer"] [data-annotation-id]:not([data-annotation="note"])');
  check((await marks.count()) >= 1, 'a highlight is drawn on the page');

  // 2. Sticky note on page 2
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await page.getByRole('button', { name: /Add note/ }).click();
  await page.locator('[data-testid="annotation-layer"]').click({ position: { x: 120, y: 160 } });
  const editor = page.getByRole('dialog', { name: 'Edit sticky note' });
  await editor.locator('textarea').fill('Remember this on page two');
  check((await page.locator('[data-annotation="note"]').count()) === 1, 'a sticky note pin is on the page');

  // 3. Reload: open the same file again, both come back
  await open();
  await page.getByRole('button', { name: /Highlights & notes/ }).click();
  const panel = page.locator('[data-testid="annotation-panel"]');
  check((await panel.locator('[data-annotation-item="highlight"]').count()) === 1, 'highlight is still there after reload');
  check((await panel.locator('[data-annotation-item="note"]').count()) === 1, 'note is still there after reload');
  check((await marks.count()) >= 1, 'highlight is drawn again on page 1 after reload');

  // 4. Tapping the note in the panel opens its page
  await panel.locator('[data-annotation-item="note"]').click();
  await page.locator('.page-badge', { hasText: 'P. 2' }).waitFor({ timeout: 5000 }).catch(() => {});
  check((await page.locator('.page-badge').innerText()).includes('2'), 'tapping the note in the panel jumps to page 2');
  check((await page.locator('[data-annotation="note"]').count()) === 1, 'the note pin is visible on its page');
  check(errors.length === 0, `no uncaught page errors ${errors.join('|')}`);
} finally {
  await browser.close();
}
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log('\nAll step 2 browser checks passed');
