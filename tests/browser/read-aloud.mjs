// Real-browser check (Chromium via Playwright): Read aloud reads a 3-page PDF from the page you're on, sentence by
// sentence, turns the pages as it goes, and says when it's finished; pause holds it; the bar fits a phone.
// Play after Finished reads the page on screen; opening and closing Ask Pip never starts a second bar at sentence 1;
// "Read from here" on selected text starts at that sentence.
// The browser's voice is replaced by a stand-in that "finishes" each sentence after 40 ms, so the test hears nothing
// and runs the same on any machine. Run: npm run build && npx vite preview --port 4173 & node tests/browser/read-aloud.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PAGES = [['First page opens here.', 'It has two sentences.'], ['The second page follows.'], ['Third and last page!']];
function threePagePdf() {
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
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } })) {
    const context = await browser.newContext({ viewport, hasTouch: name === 'phone' });
    await context.addInitScript(() => {
      try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ }
      const said = (window.__said = []);
      let timer = 0;
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => [],
        speak(u) { said.push(u.text); timer = setTimeout(() => u.onend && u.onend(), window.__ms || 40); },
        cancel() { clearTimeout(timer); },
      } });
      window.SpeechSynthesisUtterance = function (text) { this.text = text; };
    });
    const page = await context.newPage();
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'book.pdf', mimeType: 'application/pdf', buffer: threePagePdf() });
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await page.locator('.read-aloud-now').filter({ hasText: 'Finished' }).waitFor({ timeout: 8000 });
    const said = await page.evaluate(() => window.__said);
    try { assert.deepEqual(said, PAGES.flat()); } catch { failures.push(`${name}: read ${JSON.stringify(said)}`); }
    const badge = await page.locator('.page-badge').first().textContent();
    if (badge?.trim() !== 'P. 3') failures.push(`${name}: the page didn't follow the reading (${badge})`);
    const fit = await page.evaluate(() => ({ bar: document.querySelector('.read-aloud').getBoundingClientRect().right, w: innerWidth, sw: document.documentElement.scrollWidth }));
    if (fit.bar > fit.w || fit.sw > fit.w) failures.push(`${name}: the bar doesn't fit (${JSON.stringify(fit)})`);
    // Play after Finished reads the page on screen (P. 3) again, not the whole book from page 1.
    await page.evaluate(() => { window.__said.length = 0; });
    await page.getByRole('button', { name: 'Read', exact: true }).click();
    await page.locator('.read-aloud-now').filter({ hasText: 'Finished' }).waitFor({ timeout: 8000 });
    const again = await page.evaluate(() => window.__said.slice());
    if (JSON.stringify(again) !== JSON.stringify(PAGES[2])) failures.push(`${name}: play after Finished read ${JSON.stringify(again)}, not the page on screen`);
    await page.getByRole('button', { name: 'Stop reading and close' }).click();
    if (await page.locator('.read-aloud').count()) failures.push(`${name}: the bar stayed after close`);
    // Back on page 1, slower sentences: pause holds the reading, play goes on from the same sentence.
    await page.getByRole('button', { name: 'Previous page (reader bar)' }).click();
    await page.getByRole('button', { name: 'Previous page (reader bar)' }).click();
    await page.evaluate(() => { window.__ms = 600; window.__said.length = 0; });
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await page.getByRole('button', { name: 'Pause reading' }).click();
    const held = await page.evaluate(() => window.__said.slice());
    await page.waitForTimeout(900);
    if ((await page.evaluate(() => window.__said.length)) !== held.length) failures.push(`${name}: pause didn't hold`);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
    await page.getByRole('button', { name: 'Read', exact: true }).click();
    const after = await page.evaluate(() => window.__said.slice());
    if (held[0] !== PAGES[0][0] || after.at(-1) !== held.at(-1)) failures.push(`${name}: play didn't go on from the same sentence (${JSON.stringify({ held, after })})`);
    // Opening and closing Ask Pip while listening leaves ONE bar, still reading on, never back at sentence 1.
    await page.waitForTimeout(700);
    const before = await page.evaluate(() => window.__said.length);
    await page.getByRole('button', { name: 'Ask Pip' }).click();
    await page.getByRole('button', { name: 'Close document AI' }).click();
    await page.waitForTimeout(300);
    const bars = await page.locator('.read-aloud').count();
    if (bars !== 1) failures.push(`${name}: ${bars} read-aloud bars after Ask Pip opened and closed`);
    const restarted = (await page.evaluate(() => window.__said.slice())).slice(before).includes(PAGES[0][0]);
    if (restarted) failures.push(`${name}: closing Ask Pip started the reading again from the first sentence`);
    // Read from here: select words in the middle of page 1's second sentence; the reading starts at that sentence.
    await page.getByRole('button', { name: 'Stop reading and close' }).click();
    const back = page.getByRole('button', { name: 'Previous page (reader bar)' });
    while (await back.isEnabled()) await back.click();
    await page.evaluate(() => { window.__ms = 40; window.__said.length = 0; });
    await page.locator('.pdf-text span', { hasText: 'two sentences' }).first().waitFor({ state: 'attached' });
    await page.evaluate(() => {
      const span = [...document.querySelectorAll('.pdf-text span')].find((s) => s.textContent.includes('two sentences'));
      const range = document.createRange();
      range.setStart(span.firstChild, span.textContent.indexOf('two')); range.setEnd(span.firstChild, span.textContent.length - 1);
      getSelection().removeAllRanges(); getSelection().addRange(range);
      span.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}-selected.png` });
    const fromHere = page.getByRole('button', { name: 'Read from here' });
    if (!(await fromHere.count())) failures.push(`${name}: no Read from here button on the selection bar`);
    else {
      await fromHere.click();
      await page.locator('.read-aloud-now').filter({ hasText: 'Finished' }).waitFor({ timeout: 8000 });
      const heard = await page.evaluate(() => window.__said.slice());
      if (JSON.stringify(heard) !== JSON.stringify([PAGES[0][1], ...PAGES.slice(1).flat()])) failures.push(`${name}: Read from here read ${JSON.stringify(heard)}`);
      if ((await page.locator('.read-aloud').count()) !== 1) failures.push(`${name}: not one bar after Read from here`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('read aloud: reads in order, follows pages, finishes, pauses, fits phone and desktop');
