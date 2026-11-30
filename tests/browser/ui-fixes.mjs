// Real-browser check (Chromium via Playwright), from the owner's screenshots (29 Nov 2026): Pip never covers "Ask your
// PDF anything" (a short window squashed Pip's box to 0 px, so he spilled over the heading); the focus-music panel stays
// on the screen (it hung 39 px off the left); and Full screen hides the bars and the library so only the document is left.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/ui-fixes.mjs
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const browser = await chromium.launch();
const problems = [];
const visible = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }), sel);
try {
  for (const vp of [{ width: 1000, height: 570 }, { width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport: vp });
    await page.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    await page.goto(BASE);
    await page.waitForTimeout(800);
    const overlap = await page.evaluate(() => {
      const h1 = document.querySelector('.welcome-copy h1').getBoundingClientRect();
      const pip = document.querySelector('.home-cat .pip').getBoundingClientRect();
      return !(pip.bottom <= h1.top || pip.top >= h1.bottom || pip.right <= h1.left || pip.left >= h1.right);
    });
    if (overlap) problems.push(`${vp.width}x${vp.height}: Pip covers the heading`);
    const lofi = page.getByRole('button', { name: /focus music/i }).first();
    if (await lofi.isVisible().catch(() => false)) {
      await lofi.click();
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => { const b = document.querySelector('.lofi-panel').getBoundingClientRect(); return { left: b.left, right: b.right, w: innerWidth }; });
      if (r.left < 0 || r.right > r.w) problems.push(`${vp.width}x${vp.height}: the music panel is off the screen (left ${Math.round(r.left)}, right ${Math.round(r.right)})`);
    }
    await page.close();
  }

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  await page.goto(BASE);
  const pic = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#335' } }).png().toBuffer();
  await page.locator('input[type=file]').first().setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: pic });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(800);
  const before = await page.evaluate(() => document.querySelector('.pdf-stage canvas').getBoundingClientRect().width);
  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  await page.waitForTimeout(1200);
  for (const sel of ['.topbar', '.library', '.document-toolbar', '.drawing-toolbar']) if (await visible(page, sel)) problems.push(`full screen: ${sel} still shows`);
  if (!(await visible(page, '.pdf-stage canvas'))) problems.push('full screen: the document is gone');
  const after = await page.evaluate(() => document.querySelector('.pdf-stage canvas').getBoundingClientRect().width);
  if (!(after > before)) problems.push(`full screen: the page didn't get bigger (${Math.round(before)} → ${Math.round(after)} px)`);
  if (!(await page.getByRole('button', { name: 'Exit full screen' }).isVisible())) problems.push('full screen: no way out');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  if (!(await visible(page, '.document-toolbar'))) problems.push('Escape did not leave full screen');
  assert.deepEqual(problems, [], problems.join('\n'));
  console.log('PASS: Pip never covers the heading, the music panel stays on screen, and Full screen leaves only the document.');
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
