// Real-browser check (Chromium via Playwright): undo and redo drawings from the keyboard (the owner, 1 Dec 2026: "make
// keyboard support like copy and paste, undo and redo"). Two strokes; Cmd+Z leaves 1, Cmd+Shift+Z gives 2 again, Ctrl+Z
// and Ctrl+Y the same; Cmd+Z typed in a text box (search) leaves the drawing alone. iPad and phone size, light and dark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/undo-redo-keys.mjs   (SHOT=<folder> saves pictures)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF', 'latin1');
const browser = await chromium.launch();
try {
  for (const [device, viewport] of [['ipad', { width: 1024, height: 1366 }], ['phone', { width: 390, height: 844 }]]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport, hasTouch: device === 'phone' });
      await context.addInitScript((t) => { try { localStorage.setItem('pipreader.introSeen', '1'); sessionStorage.setItem('pipreader.theme', JSON.stringify(t)); } catch { /* ignore */ } }, theme);
      const page = await context.newPage();
      const strokes = () => page.evaluate(() => document.querySelectorAll('svg.drawing-layer g[data-tool]').length);
      const draw = async (dx) => { const box = await page.locator('svg.drawing-layer').first().boundingBox(); await page.mouse.move(box.x + 60 + dx, box.y + 80); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 60 + dx + i * 12, box.y + 80 + i * 8); await page.mouse.up(); await page.waitForTimeout(150); };
      const at = `${device} ${theme}`;
      await page.goto(BASE);
      await page.locator('input[type=file]').first().setInputFiles({ name: 'Blank.pdf', mimeType: 'application/pdf', buffer: PDF });
      await page.locator('svg.drawing-layer').first().waitFor();
      await page.getByRole('button', { name: 'Draw', exact: true }).filter({ visible: true }).first().click();
      await page.getByRole('button', { name: 'Pen', exact: true }).click();
      await draw(0); await draw(80);
      assert.equal(await strokes(), 2, `${at}: two strokes drawn`);
      await page.keyboard.press('Meta+z');
      assert.equal(await strokes(), 1, `${at}: Cmd+Z undoes the last stroke`);
      if (SHOT) await page.screenshot({ path: `${SHOT}/${device}-${theme}-after-cmd-z.png` });
      await page.keyboard.press('Meta+Shift+z');
      assert.equal(await strokes(), 2, `${at}: Cmd+Shift+Z brings it back`);
      await page.keyboard.press('Control+z');
      assert.equal(await strokes(), 1, `${at}: Ctrl+Z undoes`);
      await page.keyboard.press('Control+y');
      assert.equal(await strokes(), 2, `${at}: Ctrl+Y redoes`);
      await page.keyboard.press('Control+f');
      const search = page.locator('input[type=search], input[placeholder*="earch" i]').filter({ visible: true }).first();
      await search.fill('hello');
      await search.press('Meta+z'); await search.press('Control+z');
      assert.equal(await strokes(), 2, `${at}: Cmd+Z in a text box leaves the drawing alone`);
      if (SHOT) await page.screenshot({ path: `${SHOT}/${device}-${theme}-typing-untouched.png` });
      console.log(`ok ${at}: 2 strokes, Cmd+Z 1, Cmd+Shift+Z 2, Ctrl+Z 1, Ctrl+Y 2, text box untouched 2`);
      await context.close();
    }
  }
} finally { await browser.close(); }
