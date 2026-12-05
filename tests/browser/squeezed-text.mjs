// Real-browser check (Chromium via Playwright): no squeezed text (the owner, 1 Dec 2026: "bug text"). On a picture,
// add Layer 2 and press its Delete: the "Delete Layer 2 and everything drawn on it?" box must take the whole row (it
// was 40 px wide, one word per line). Then Save notes: "0 / 20,000 characters" and "One download per press" must sit
// apart, not run together. Phone 390x844 and iPad 1024x1366, light and dark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/squeezed-text.mjs  (SHOT=prefix saves pictures)
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT;
const picture = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#f4efe4' } }).png().toBuffer();
const SCREENS = { phone: { width: 390, height: 844 }, ipad: { width: 1024, height: 1366 } };
const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries(SCREENS)) for (const theme of ['light', 'dark']) {
    const tag = `${name}-${theme}`;
    const context = await browser.newContext({ viewport, hasTouch: name === 'phone', isMobile: name === 'phone', deviceScaleFactor: 1 });
    await context.addInitScript((t) => { try { localStorage.setItem('pipreader.introSeen', '1'); sessionStorage.setItem('pipreader.theme', JSON.stringify(t)); } catch { /* ignore */ } }, theme);
    const page = await context.newPage();
    try {
      await page.goto(BASE);
      await page.locator('input[type=file]').first().setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: picture });
      await page.locator('svg.drawing-layer').first().waitFor();
      await page.getByRole('button', { name: 'Draw', exact: true }).filter({ visible: true }).first().click();
      const layers = page.getByRole('button', { name: 'Layers', exact: true }).filter({ visible: true }).first();
      if ((await layers.getAttribute('aria-expanded')) === 'false') await layers.click();
      await page.getByRole('button', { name: 'Add layer' }).click();
      await page.getByRole('button', { name: 'Delete Layer 2' }).click();
      const note = page.locator('.drawing-layers li .layer-note').first();
      await note.scrollIntoViewIfNeeded();
      const sizes = await note.evaluate((el) => {
        const row = el.closest('li').getBoundingClientRect(); const box = el.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3;
        return { note: Math.round(box.width), row: Math.round(row.width), lines: Math.round(box.height / lh) };
      });
      if (SHOT) await page.screenshot({ path: `${SHOT}-${tag}-delete-layer.png` });
      if (sizes.note < sizes.row * 0.8) failures.push(`${tag}: the Delete Layer box is ${sizes.note} px in a ${sizes.row} px row (${sizes.lines} lines)`);
      await page.getByRole('button', { name: 'Keep layer' }).click();
      await page.keyboard.press('Escape');
      if (name === 'phone') await page.getByRole('button', { name: 'More reader actions' }).click().catch(() => {});
      await page.getByRole('button', { name: /Save notes/ }).filter({ visible: true }).first().click();
      const meta = await page.locator('.export-meta').evaluate((el) => { const [a, b] = [...el.children].map((c) => c.getBoundingClientRect()); return { gap: Math.round(b.top >= a.bottom - 1 ? 99 : b.left - a.right), display: getComputedStyle(el).display }; });
      if (SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: `${SHOT}-${tag}-save-notes.png` }); } // after the dialog's rise
      if (!(meta.display === 'flex' && meta.gap >= 8)) failures.push(`${tag}: "characters" and "One download per press" are ${meta.gap} px apart (display ${meta.display})`);
      console.log(`${tag}: Delete Layer box ${sizes.note}/${sizes.row} px, ${sizes.lines} lines; Save notes gap ${meta.gap} px`);
    } catch (error) {
      failures.push(error instanceof Error ? error.message.split('\n')[0] : String(error));
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
if (failures.length) { console.log(`FAIL (${failures.length} problems in 8 checks):\n- ${failures.join('\n- ')}`); process.exitCode = 1; }
else console.log('PASS: the Delete Layer box takes the whole row and the Save notes counts sit apart, phone and iPad, light and dark.');
