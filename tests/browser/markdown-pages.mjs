// Real-browser check (Chromium via Playwright): a Markdown file opens as pages (the owner, 30 Nov 2026: "Md files. Put a
// button that open in pipreader"). Headings, lists, code, a table and links are drawn on letter-size pages; a long file
// has several; you can draw on a page like on a PDF's; search finds a word and its page; Save a copy still saves the
// .md itself. A phone fits it.
// Run: npm run build && npx vite preview --port 4178 --host 127.0.0.1 --strictPort & APP_URL=http://127.0.0.1:4178/ node tests/browser/markdown-pages.mjs
// SHOTS=<folder> also saves screenshots (desktop and phone).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://127.0.0.1:4178/';
const SHOTS = process.env.SHOTS;
const NOTES = Buffer.from([
  '# Lease notes', '', 'Rent is **due** on the *first* day. See [the guide](https://ghostchat.tech/docs).', '',
  '## Checklist', '- Keys', '  - Spare key', '1. Pay rent', '2. Read the rules', '- [x] Signed', '', '> Ask the landlord about pets.', '',
  '```js', 'const rent = 900;', '```', '', '| Item | Cost |', '|------|-----:|', '| Rent | $900 |', '| Water | $30 |', '', '---', '',
  ...Array.from({ length: 120 }, (_, i) => `Paragraph ${i + 1}: the tenant keeps the garden tidy and reports repairs within a week.`).flatMap((p) => [p, '']),
  'The word zanzibar is on the last page.',
].join('\n'));

const browser = await chromium.launch();
try {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const phone = viewport.width < 500;
    const context = await browser.newContext({ viewport, acceptDownloads: true });
    await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    const page = await context.newPage();
    const crashes = [];
    page.on('pageerror', (e) => crashes.push(e.message));
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'lease-notes.md', mimeType: 'text/markdown', buffer: NOTES });
    await page.locator('.reader-doc', { hasText: 'lease-notes.md' }).waitFor();
    await page.locator('.pdf-stage canvas').first().waitFor();
    if (!phone) {
      const total = Number((await page.locator('.page-jump > span').first().innerText()).replace(/\D/g, ''));
      assert.ok(total >= 3, `a long file has several pages (${total})`);
    }
    // The first page is drawn: mostly white paper with dark text on it (not blank, not a text list).
    const inkOf = () => {
      const canvas = document.querySelector('.pdf-stage canvas');
      if (!canvas || !canvas.width) return 0;
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 16) if (data[i] < 90 && data[i + 1] < 90 && data[i + 2] < 90) dark += 1;
      return dark / (data.length / 16);
    };
    await page.waitForFunction(inkOf, null, { timeout: 15000 }).catch(() => {});
    const ink = await page.evaluate(inkOf);
    assert.ok(ink > 0.005 && ink < 0.3, `the page has text on white (${ink.toFixed(3)} dark)`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/markdown-${phone ? 'phone' : 'desktop'}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sideways');
    if (!phone) {
      // Draw on it, like on a PDF's page.
      await page.getByRole('button', { name: 'Draw', exact: true }).first().click();
      await page.getByRole('button', { name: 'Pen', exact: true }).click();
      const box = await page.locator('svg.drawing-layer').first().boundingBox();
      await page.mouse.move(box.x + box.width * 0.2, box.y + Math.min(box.height * 0.5, 300));
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.06), box.y + Math.min(box.height * 0.5, 300));
      await page.mouse.up();
      await page.locator('svg.drawing-layer path').first().waitFor({ state: 'attached' });
      console.log('PASS: a Markdown file opens as drawn pages (several for a long file), and you can draw on one.');
      // Search finds the word, on its page.
      await page.keyboard.press('Control+f');
      await page.getByLabel('Search document text').fill('zanzibar');
      await page.locator('.text-passage', { hasText: /Page \d+ · .*zanzibar/ }).first().waitFor();
      console.log('PASS: search finds a word in the Markdown file, with its page.');
      // Save a copy: the .md itself.
      await page.keyboard.press('Escape');
      const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a copy', exact: true }).click()]);
      assert.equal(file.suggestedFilename(), 'lease-notes.md');
      assert.ok((await readFile(await file.path())).equals(NOTES), 'the same bytes');
      console.log('PASS: Save a copy saves the .md file itself.');
    } else console.log('PASS: on a 390 px phone the Markdown page shows and nothing goes sideways.');
    assert.deepEqual(crashes, [], 'no page errors');
    await context.close();
  }
} finally {
  await browser.close();
}
