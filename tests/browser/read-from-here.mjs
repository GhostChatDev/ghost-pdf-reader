// Real-browser check (Chromium via Playwright) for "Read from here" (review, 2 Dec 2026):
// - a word that is also in an earlier sentence ("Pip" in "Then Pip reads on.") starts at the sentence it was selected in;
// - continuous and two-page views showed the selection bar on every page, each with its own Read from here; page 1's
//   started at page 1. Only the page with the selection offers it now, and it reads from there.
// The voice is a silent stand-in. Run: npm run build && npx vite preview --port 4173 & node tests/browser/read-from-here.mjs
// SHOT=/path/prefix also saves screenshots (light and dark).
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PAGES = [['Pip opens the book.', 'Then Pip reads on.'], ['Page two starts here.'], ['The end!']];
function pdf() {
  const n = PAGES.length;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${PAGES.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`];
  const font = 3 + n * 2;
  PAGES.forEach((lines, i) => {
    const s = lines.map((l, j) => `BT /F1 20 Tf 60 ${760 - j * 30} Td (${l}) Tj ET`).join('\n');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  });
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((b, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
// Selects `words` inside the text-layer span that holds `inSpan`, as a mouse would, and lets go.
const select = (page, words, inSpan = words) => page.evaluate(([words, inSpan]) => {
  const span = [...document.querySelectorAll('.pdf-text span')].find((s) => s.textContent.includes(inSpan));
  const at = span.textContent.indexOf(words, span.textContent.indexOf(inSpan));
  const range = document.createRange();
  range.setStart(span.firstChild, at); range.setEnd(span.firstChild, at + words.length);
  getSelection().removeAllRanges(); getSelection().addRange(range);
  span.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
}, [words, inSpan]);
const heard = async (page) => {
  await page.locator('.read-aloud-now').filter({ hasText: 'Finished' }).waitFor({ timeout: 8000 });
  return page.evaluate(() => window.__said.splice(0));
};

const browser = await chromium.launch();
const failures = [];
try {
  for (const scheme of ['light', 'dark']) for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, ipad: { width: 1024, height: 1366 } })) {
    const tag = `${name}-${scheme}`;
    const context = await browser.newContext({ viewport, hasTouch: name === 'phone', colorScheme: scheme });
    await context.addInitScript(() => {
      try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ }
      const said = (window.__said = []);
      let timer = 0;
      Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [], speak(u) { said.push(u.text); timer = setTimeout(() => u.onend && u.onend(), 40); }, cancel() { clearTimeout(timer); } } });
      window.SpeechSynthesisUtterance = function (text) { this.text = text; };
    });
    const page = await context.newPage();
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'book.pdf', mimeType: 'application/pdf', buffer: pdf() });
    await page.locator('.pdf-text span', { hasText: 'Then Pip' }).first().waitFor({ state: 'attached' });
    // 1. "Pip" selected in the second sentence: reading starts there, not at "Pip opens the book."
    await select(page, 'Pip', 'Then Pip');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${tag}-selected.png` });
    await page.getByRole('button', { name: 'Read from here' }).click();
    const first = await heard(page);
    if (first[0] !== PAGES[0][1]) failures.push(`${tag}: "Pip" selected in "${PAGES[0][1]}" read ${JSON.stringify(first)}`);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${tag}-reading.png` });
    await page.getByRole('button', { name: 'Stop reading and close' }).click();
    if (name !== 'ipad') { await context.close(); continue; } // the View button is in the iPad and desktop bar
    // 2. Continuous, then two-page view: select on page 2; one Read from here, and it reads page 2 on.
    const back = page.getByRole('button', { name: 'Previous page (reader bar)' });
    for (const mode of ['continuous', 'two-page']) {
      while (await back.isEnabled()) await back.click();
      await page.getByRole('button', { name: /^View: / }).click();
      await page.getByRole('button', { name: `View: ${mode}` }).waitFor();
      await page.locator('.pdf-text span', { hasText: 'Page two' }).first().waitFor({ state: 'attached', timeout: 8000 });
      await select(page, 'two starts');
      const buttons = page.getByRole('button', { name: 'Read from here' });
      const count = await buttons.count();
      if (count !== 1) failures.push(`${tag} ${mode}: ${count} Read from here buttons after selecting on page 2`);
      await buttons.first().click();
      const said = await heard(page);
      if (said[0] !== PAGES[1][0]) failures.push(`${tag} ${mode}: Read from here on page 2 read ${JSON.stringify(said)}`);
      await page.getByRole('button', { name: 'Stop reading and close' }).click();
      await page.evaluate(() => getSelection().removeAllRanges());
    }
    await context.close();
  }
} finally {
  await browser.close();
}
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log('Read from here: the selected sentence on phone and iPad, light and dark; one button in continuous and two-page views');
