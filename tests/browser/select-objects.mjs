// Real-browser check (Chromium via Playwright): the Pick tool selects drawings, notes and pictures (the owner, 1 Dec
// 2026: "make keyboard support like copy and paste, undo and redo"; copy and paste need a selection first). A picture, a
// sticky note and two lines; tap a line: a frame and Delete show, the Delete key removes it; tap the note, the Delete
// button removes it; a loop around the page picks the other line and the picture; Backspace typed in a text box (renaming a layer)
// leaves them; Backspace on the page removes them. iPad and phone size, light and dark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/select-objects.mjs   (SHOT=<folder> saves pictures)
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF', 'latin1');
const picture = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#7fb7e8' } }).png().toBuffer();
const browser = await chromium.launch();
try {
  for (const [device, viewport] of [['ipad', { width: 1024, height: 1366 }], ['phone', { width: 390, height: 844 }]]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport, hasTouch: device === 'phone' });
      await context.addInitScript((t) => { try { localStorage.setItem('pipreader.introSeen', '1'); sessionStorage.setItem('pipreader.theme', JSON.stringify(t)); } catch { /* ignore */ } }, theme);
      const page = await context.newPage();
      const count = () => page.evaluate(() => ({ lines: document.querySelectorAll('svg.drawing-layer g[data-tool]').length, notes: document.querySelectorAll('svg.drawing-layer rect[fill="#fff3b0"]').length, pictures: document.querySelectorAll('svg.drawing-layer image.layer-photo').length }));
      const svg = () => page.locator('svg.drawing-layer').first().boundingBox();
      const draw = async (dx) => { const box = await svg(); await page.mouse.move(box.x + 60 + dx, box.y + 80); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 60 + dx + i * 12, box.y + 80 + i * 8); await page.mouse.up(); await page.waitForTimeout(150); };
      const at = `${device} ${theme}`;
      await page.goto(BASE);
      await page.locator('input[type=file]').first().setInputFiles({ name: 'Blank.pdf', mimeType: 'application/pdf', buffer: PDF });
      await page.locator('svg.drawing-layer').first().waitFor();
      await page.getByRole('button', { name: 'Draw', exact: true }).filter({ visible: true }).first().click();
      await page.locator('.drawing-toolbar input[type=file][accept="image/*"]').first().setInputFiles({ name: 'sky.png', mimeType: 'image/png', buffer: picture });
      await page.locator('svg.drawing-layer image.layer-photo').first().waitFor();
      await page.getByRole('button', { name: 'Pen', exact: true }).click();
      await draw(0); await draw(150);
      await page.getByRole('button', { name: 'Sticky note', exact: true }).click();
      let box = await svg();
      await page.mouse.click(box.x + 40, box.y + 200);
      await page.locator('#note-sheet-text').fill('Look here');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      assert.deepEqual(await count(), { lines: 2, notes: 1, pictures: 1 }, `${at}: a picture, a note and two lines`);
      if (SHOT) await page.screenshot({ path: `${SHOT}/${device}-${theme}-toolbar.png` });
      await page.getByRole('button', { name: 'Select drawings, notes and pictures' }).click();
      await page.locator('svg.pick-layer').first().waitFor(); // Pick loads the first time it is used
      box = await svg();
      await page.mouse.click(box.x + 60 + 48, box.y + 80 + 32); // on the first line
      await page.locator('rect.pick-frame').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Delete', exact: true }).isVisible(), true, `${at}: Delete shows by the frame`);
      if (SHOT) await page.screenshot({ path: `${SHOT}/${device}-${theme}-line-picked.png` });
      await page.keyboard.press('Delete');
      assert.deepEqual(await count(), { lines: 1, notes: 1, pictures: 1 }, `${at}: the Delete key removes the line`);
      await page.mouse.click(box.x + 50, box.y + 210); // inside the note
      await page.locator('rect.pick-frame').waitFor();
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      assert.deepEqual(await count(), { lines: 1, notes: 0, pictures: 1 }, `${at}: the Delete button removes the note`);
      const low = Math.min(box.height, viewport.height - box.y) - 5; // the loop stays on screen
      const loop = [[5, 5], [box.width - 5, 5], [box.width - 5, low], [5, low], [5, 8]];
      await page.mouse.move(box.x + 5, box.y + 5); await page.mouse.down();
      for (const [x, y] of loop) await page.mouse.move(box.x + x, box.y + y, { steps: 8 });
      await page.mouse.up();
      await page.locator('rect.pick-frame').waitFor();
      if (SHOT) await page.screenshot({ path: `${SHOT}/${device}-${theme}-loop-picked.png` });
      await page.getByRole('button', { name: 'Layers', exact: true }).click(); // a text box: renaming the picture's layer
      await page.getByRole('button', { name: 'Draw on sky' }).dblclick();
      const box1 = page.getByRole('textbox', { name: 'Rename sky' });
      await box1.fill('sky2'); await box1.press('Backspace'); await box1.press('Delete'); await box1.press('Escape');
      assert.deepEqual(await count(), { lines: 1, notes: 0, pictures: 1 }, `${at}: Backspace and Delete in a text box leave the drawing alone`);
      await page.evaluate(() => (document.activeElement instanceof HTMLElement) && document.activeElement.blur());
      await page.keyboard.press('Backspace');
      assert.deepEqual(await count(), { lines: 0, notes: 0, pictures: 0 }, `${at}: Backspace removes the line and the picture picked by the loop`);
      assert.equal(await page.locator('rect.pick-frame').count(), 0, `${at}: the frame goes too`);
      console.log(`ok ${at}: tap line + Delete key, tap note + Delete button, loop picks line + picture, text box untouched, Backspace removes`);
      await context.close();
    }
  }
  // Review fixes. Pick's code loads the first time it is used. While it loads (slow), a line drawn must not appear; when
  // the load fails (offline, or an old file gone after a new version went live), the reader stays up and says so.
  for (const [mode, handle] of [['slow', async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue(); }], ['offline', (route) => route.abort()]]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); // page.route sees the files
    await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    const page = await context.newPage();
    await page.route(/PickLayer[^/]*\.js/, handle);
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Blank.pdf', mimeType: 'application/pdf', buffer: PDF });
    await page.locator('svg.drawing-layer').first().waitFor();
    await page.getByRole('button', { name: 'Draw', exact: true }).filter({ visible: true }).first().click();
    await page.getByRole('button', { name: 'Select drawings, notes and pictures' }).click();
    const box = await page.locator('svg.drawing-layer').first().boundingBox();
    await page.mouse.move(box.x + 60, box.y + 80); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 60 + i * 12, box.y + 80 + i * 8);
    await page.mouse.up();
    if (mode === 'slow') {
      await page.locator('svg.pick-layer').first().waitFor();
      assert.equal(await page.locator('svg.drawing-layer g[data-tool]').count(), 0, 'slow load: a stroke with Pick on draws no line');
    } else {
      await page.getByText('Pick could not load. Check your internet connection, then reload PipReader.').waitFor({ timeout: 5000 });
      assert.equal(await page.getByText('Something went wrong on this screen.').count(), 0, 'offline: the reader stays up');
      assert.equal(await page.locator('svg.drawing-layer').count() > 0, true, 'offline: the page is still there');
    }
    if (SHOT) await page.screenshot({ path: `${SHOT}/phone-pick-${mode}.png` });
    console.log(`ok phone pick ${mode}`);
    await context.close();
  }
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message.split('\n')[0] : error}`);
  process.exitCode = 1;
} finally { await browser.close(); }
