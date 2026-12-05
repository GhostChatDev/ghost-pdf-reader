// Real-browser check (Chromium via Playwright): copy and paste (the owner, 1 Dec 2026: "make keyboard support like copy
// and paste, undo and redo"). A two-page file with words on page 1; a picture, two lines and a note. With Pick: tap a
// line, Cmd/Ctrl+C, Cmd/Ctrl+V twice: two copies, each lower and further right; one Undo takes the last paste back,
// Redo brings it back. A loop picks the picture and the note; on page 2 Cmd/Ctrl+V puts them there. Cmd/Ctrl+V typed in
// a text box does nothing. With Select, page text copies as plain text, a line break between lines. iPad and phone
// size, light and dark.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/copy-paste.mjs   (SHOT=<folder> saves pictures)
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT;
function pdf() { // two pages; page 1: two lines of words
  const text = 'BT /F1 26 Tf 60 760 Td (Chapter 1) Tj ET BT /F1 14 Tf 60 720 Td (This page has real words.) Tj ET';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`];
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${out.length}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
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
      const firstPoints = () => page.evaluate(() => [...document.querySelectorAll('svg.drawing-layer g[data-tool] path')].map((p) => p.getAttribute('d').match(/M\s*([\d.]+)[ ,]([\d.]+)/)?.slice(1).map(Number)));
      const at = `${device} ${theme}`;
      await page.goto(BASE);
      await page.locator('input[type=file]').first().setInputFiles({ name: 'Two.pdf', mimeType: 'application/pdf', buffer: pdf() });
      await page.locator('.pdf-text span').first().waitFor();
      // Page text, with Select: two lines selected copy as two lines, not one glued word.
      const copied = await page.evaluate(async () => {
        const spans = [...document.querySelectorAll('.pdf-text span')].filter((s) => s.textContent);
        const r = document.createRange(); r.setStart(spans[0].firstChild, 3); r.setEnd(spans[spans.length - 1].firstChild, 14);
        getSelection().removeAllRanges(); getSelection().addRange(r);
        spans[0].dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); // the selection is made: as a finger or mouse ends it
        await new Promise((done) => setTimeout(done, 500));
        let got = null;
        const grab = (e) => { got = e.clipboardData.getData('text/plain') || `(browser's own) ${getSelection().toString()}`; };
        window.addEventListener('copy', grab);
        document.execCommand('copy');
        window.removeEventListener('copy', grab);
        getSelection().removeAllRanges();
        return got;
      });
      assert.equal(copied, 'pter 1\nThis page has', `${at}: page text copies line by line`);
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
      await page.getByRole('button', { name: 'Select drawings, notes and pictures' }).click();
      await page.locator('svg.pick-layer').first().waitFor();
      box = await svg();
      await page.mouse.click(box.x + 60 + 48, box.y + 80 + 32); // on the first line
      await page.locator('rect.pick-frame').waitFor();
      await page.keyboard.press('ControlOrMeta+c');
      await page.keyboard.press('ControlOrMeta+v');
      await page.waitForTimeout(150);
      await page.keyboard.press('ControlOrMeta+v');
      await page.waitForTimeout(150);
      assert.deepEqual(await count(), { lines: 4, notes: 1, pictures: 1 }, `${at}: two pastes, two more lines`);
      const [l1, , p1, p2] = await firstPoints();
      assert.ok(p1[0] > l1[0] && p1[1] > l1[1] && p2[0] > p1[0] && p2[1] > p1[1], `${at}: each copy lands lower and further right (${l1} ${p1} ${p2})`);
      if (SHOT) await page.screenshot({ path: `${SHOT}/${device}-${theme}-pasted.png` });
      await page.getByRole('button', { name: 'Undo drawing' }).click();
      assert.deepEqual(await count(), { lines: 3, notes: 1, pictures: 1 }, `${at}: one Undo takes the last paste back`);
      await page.getByRole('button', { name: 'Redo drawing' }).click();
      assert.deepEqual(await count(), { lines: 4, notes: 1, pictures: 1 }, `${at}: Redo brings it back`);
      // A loop around the note and the picture (the lower part of the page), copied, then pasted on page 2.
      box = await svg();
      const low = Math.min(box.height, viewport.height - box.y) - 5;
      await page.mouse.move(box.x + 5, box.y + 150); await page.mouse.down();
      for (const [x, y] of [[box.width - 5, 150], [box.width - 5, low], [5, low], [5, 153]]) await page.mouse.move(box.x + x, box.y + y, { steps: 8 });
      await page.mouse.up();
      await page.locator('rect.pick-frame').waitFor();
      await page.keyboard.press('ControlOrMeta+c');
      await page.getByRole('button', { name: 'Next page (reader bar)' }).click();
      await page.waitForFunction(() => document.querySelectorAll('svg.drawing-layer g[data-tool]').length === 0);
      await page.keyboard.press('ControlOrMeta+v');
      await page.locator('svg.drawing-layer image.layer-photo').first().waitFor();
      const two = await count();
      assert.equal(two.pictures, 1, `${at}: the picture pasted on page 2`);
      assert.equal(two.notes, 1, `${at}: the note pasted on page 2`);
      if (SHOT) await page.screenshot({ path: `${SHOT}/${device}-${theme}-page2.png` });
      // Cmd/Ctrl+V typed in a text box is the text box's own.
      await page.getByRole('button', { name: 'Layers', exact: true }).click();
      await page.getByRole('button', { name: 'Draw on sky copy' }).dblclick();
      const rename = page.getByRole('textbox', { name: 'Rename sky copy' });
      await rename.press('ControlOrMeta+v'); await rename.press('Escape');
      assert.deepEqual(await count(), two, `${at}: Cmd/Ctrl+V in a text box pastes nothing on the page`);
      console.log(`ok ${at}: page text line by line, copy + 2 pastes shifted, one Undo per paste, Redo, picture and note pasted on page 2, text box untouched`);
      await context.close();
    }
  }
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message.split('\n').slice(0, 6).join(' | ') : error}`);
  process.exitCode = 1;
} finally { await browser.close(); }
