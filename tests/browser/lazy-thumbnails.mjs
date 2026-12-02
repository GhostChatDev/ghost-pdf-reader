// Real-browser check (Chromium via Playwright): blank books on phones (the owner, 1 Dec 2026: "some pdf or books cant
// see the text inside. its blank with 300 pages.. must read all files inside.. and optimize it"). Opening the
// thumbnails of a 300-page book drew all 300 small pages at once; now only the ones near the screen are drawn, the
// last one is drawn when you scroll to it, and tapping a thumbnail still goes to its page. iPad and phone, light and dark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/lazy-thumbnails.mjs
// (SHOTS=<folder> also saves a screenshot of each size and theme.)
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PAGES = 300;
function pdf(n, w = 595, h = 842) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`];
  for (let i = 0; i < n; i += 1) {
    const s = `BT /F1 24 Tf 60 760 Td (Page ${i + 1}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + n * 2} 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
// A thumbnail is drawn once its canvas has the page's small size (a canvas never drawn keeps the default 300x150).
const drawnThumbnails = () => [...document.querySelectorAll('.thumbnail-strip canvas')].filter((c) => !(c.width === 300 && c.height === 150)).length;
// How many thumbnail places the screen shows right now (an iPad shows about 25, a phone about 6).
const onScreen = () => [...document.querySelectorAll('.thumbnail-strip > *')].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).length;

const sizes = { ipad: [{ width: 1024, height: 1366 }, 2], phone: [{ width: 390, height: 844 }, 3] };
const book = pdf(PAGES);
const browser = await chromium.launch();
const failures = [];
const report = {};
try {
  for (const size of Object.keys(sizes)) for (const scheme of ['light', 'dark']) {
    const [viewport, dpr] = sizes[size];
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, isMobile: viewport.width < 700, hasTouch: true, colorScheme: scheme });
    await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    const page = await context.newPage();
    const where = `${size} ${scheme}`;
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'book.pdf', mimeType: 'application/pdf', buffer: book });
    await page.locator('.pdf-stage canvas').first().waitFor();
    // The Thumbnails button sits in the page toolbar (a sheet on phones), so it is pressed the way a script can on both.
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Thumbnails').click());
    await page.locator('.thumbnail-strip').waitFor();
    await page.waitForTimeout(3000);
    const drawn = await page.evaluate(drawnThumbnails);
    const visible = await page.evaluate(onScreen);
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `thumbnails-${size}-${scheme}.png`) });
    // Near the screen (NearScreen): what it shows and up to a screen and a half above and below, never the whole book.
    if (drawn > 4 * visible || drawn >= 60) failures.push(`${where}: opening the thumbnails drew ${drawn} of ${PAGES} with ${visible} on screen (only those near the screen should be drawn)`);
    if (drawn < 1) failures.push(`${where}: no thumbnail was drawn`);
    // Scroll to the last thumbnail: it gets drawn when you reach it, and tapping it goes to page 300.
    await page.evaluate(() => document.querySelector('.thumbnail-strip').lastElementChild.scrollIntoView());
    const last = page.getByRole('button', { name: `Go to page ${PAGES}`, exact: true });
    await last.waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForFunction((n) => { const c = document.querySelector(`[aria-label="Go to page ${n}"] canvas`); return c && !(c.width === 300 && c.height === 150); }, PAGES, { timeout: 15000 }).catch(() => failures.push(`${where}: the last thumbnail was not drawn after scrolling to it`));
    const drawnAtEnd = await page.evaluate(drawnThumbnails);
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `thumbnails-end-${size}-${scheme}.png`) });
    if (drawnAtEnd >= 60) failures.push(`${where}: after scrolling to the end ${drawnAtEnd} thumbnails stay drawn (the ones far away should be let go)`);
    await last.click().catch(() => failures.push(`${where}: the last thumbnail could not be tapped`));
    await page.waitForFunction((n) => document.querySelector('.page-jump input')?.value === String(n), PAGES, { timeout: 5000 }).catch(() => {});
    const shown = await page.locator('.page-jump input').inputValue();
    if (shown !== String(PAGES)) failures.push(`${where}: tapping the last thumbnail showed page ${shown}, not ${PAGES}`);
    report[where] = { onScreen: visible, drawnOnOpen: drawn, drawnAfterScrollingToTheEnd: drawnAtEnd, pageAfterTap: shown };
    await context.close();
  }
  // Review fixes (reviewer, 2 Dec 2026). A book of wide pages (slides): a waiting thumbnail kept a tall portrait room, so
  // the strip jumped as thumbnails were drawn (on a phone the thumbnail you scrolled to moved 750 px, off the screen).
  // And the keyboard: Tab from thumbnail 1 stopped at the last drawn one (main reached 2..41), so far pages were unreachable.
  for (const size of Object.keys(sizes)) {
    const [viewport, dpr] = sizes[size];
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, isMobile: viewport.width < 700, hasTouch: true });
    await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    const page = await context.newPage();
    const where = `${size} wide pages`;
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'slides.pdf', mimeType: 'application/pdf', buffer: pdf(PAGES, 842, 595) });
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Thumbnails').click());
    await page.locator('.thumbnail-strip').waitFor();
    await page.waitForTimeout(2500);
    const top = () => document.querySelector('.thumbnail-strip').children[149].getBoundingClientRect().top;
    await page.evaluate(() => document.querySelector('.thumbnail-strip').children[149].scrollIntoView({ block: 'center' }));
    const before = await page.evaluate(top);
    await page.waitForTimeout(2500);
    const moved = Math.round((await page.evaluate(top)) - before);
    if (Math.abs(moved) > 40) failures.push(`${where}: thumbnail 150 moved ${moved} px after scrolling to it (the strip jumped)`);
    await page.evaluate(() => document.querySelector('.thumbnail-strip').children[0].scrollIntoView());
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: 'Go to page 1', exact: true }).focus();
    const focused = [];
    for (let i = 0; i < 40; i += 1) { await page.keyboard.press('Tab'); focused.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName)); }
    const expected = Array.from({ length: 40 }, (_, i) => `Go to page ${i + 2}`);
    if (focused.join() !== expected.join()) failures.push(`${where}: Tab from thumbnail 1 went to ${focused.join(', ')} (expected pages 2 to 41)`);
    report[where] = { thumbnail150Moved: moved, tabReached: focused.filter((f) => f?.startsWith('Go to page')).length };
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
assert.deepEqual(failures, [], failures.join('\n'));
console.log(`thumbnails: only those near the screen drawn on open (not all ${PAGES}), the last one drawn when reached and it opens its page`);
