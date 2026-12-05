// Real-browser check (Chromium via Playwright), on a phone (390x844) and a tablet (1024x1366): every drawing tool has
// its own icon and a name you can see; the sticky note is asked in PipReader's own box (Escape or Cancel leave nothing,
// Enter or Add add it, it stays in view with a phone's keyboard up); layer names, Delete layer and Clear page ask in
// PipReader too. The browser's own boxes never open (the owner's Android app showed "The page at ... says").
// Run: npm run build && npx vite preview --host 127.0.0.1 --port 4173 & APP_URL=http://127.0.0.1:4173/ node tests/browser/tool-icons-note-box.mjs
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const picture = await sharp({ create: { width: 800, height: 1000, channels: 3, background: '#f6efe2' } }).png().toBuffer();
const TOOLS = ['Select text', 'Pen', 'Pencil', 'Marker', 'Highlighter', 'Sticky note', 'Eraser', 'More brushes'];
const notes = (page) => page.locator('svg.drawing-layer rect[fill="#fff3b0"]').count();
const strokes = (page) => page.locator('svg.drawing-layer g[data-tool]').count();

async function tapPage(page, fx, fy) {
  const box = await page.locator('svg.drawing-layer').first().boundingBox();
  await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
}

async function check(viewport, label) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: viewport.width < 800 });
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await context.newPage();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(`${d.type()}: ${d.message()}`); void d.dismiss(); });
  try {
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: picture });
    await page.locator('svg.drawing-layer').first().waitFor();
    await page.locator('.reader-dock, body').getByRole('button', { name: 'Draw', exact: true }).first().click();

    // 1. One icon per tool, and each tool's name shows on screen.
    const looks = [];
    for (const name of TOOLS) {
      const button = page.getByRole('button', { name, exact: true });
      const icon = await button.locator('svg.lucide').getAttribute('class');
      const text = (await button.innerText()).trim();
      assert.ok(text, `${name}: its name shows under the icon`);
      assert.ok(await button.locator('.tool-name').isVisible(), `${name}: the name is visible`);
      looks.push(icon);
    }
    assert.equal(new Set(looks).size, TOOLS.length, `every tool looks different: ${looks.join(' | ')}`);

    // 2. The sticky note: a tap opens PipReader's own box; Escape leaves nothing.
    await page.getByRole('button', { name: 'Sticky note', exact: true }).click();
    await tapPage(page, 0.3, 0.3);
    const sheet = page.getByRole('dialog', { name: 'Sticky note' });
    await sheet.waitFor({ timeout: 3000 });
    const box = sheet.getByRole('textbox');
    assert.equal(await box.evaluate((el) => el === document.activeElement), true, 'the text box is ready to type in');
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await notes(page), 0, 'Escape: no note');

    // Cancel (a tap by accident) leaves nothing.
    await tapPage(page, 0.3, 0.3);
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await notes(page), 0, 'Cancel: no note');

    // Add with nothing written does nothing; Enter adds the note.
    await tapPage(page, 0.3, 0.3);
    assert.equal(await sheet.getByRole('button', { name: 'Add' }).isDisabled(), true, 'Add waits for some words');
    await box.fill('Buy milk');
    await page.keyboard.press('Enter');
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await notes(page), 1, 'Enter: the note is on the page');
    assert.match(await page.locator('svg.drawing-layer text').first().textContent(), /Buy milk/);

    // Add adds too.
    await tapPage(page, 0.5, 0.6);
    await box.fill('Page 4');
    await sheet.getByRole('button', { name: 'Add' }).click();
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await notes(page), 2, 'Add: a second note');

    // A phone's keyboard comes up once the box opens (the app's WebView shrinks): the box stays open and all on screen.
    if (viewport.width < 800) {
      await tapPage(page, 0.2, 0.15);
      await sheet.waitFor();
      await page.setViewportSize({ width: viewport.width, height: 420 });
      await page.waitForTimeout(300);
      const at = await sheet.boundingBox();
      assert.ok(at && at.y >= 0 && at.y + at.height <= 420, `with the keyboard up the box stays on screen (${at && Math.round(at.y)}..${at && Math.round(at.y + at.height)} of 420)`);
      assert.equal(await box.evaluate((el) => el === document.activeElement), true, 'still ready to type');
      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      await page.setViewportSize(viewport);
      await page.waitForTimeout(300);
      assert.equal(await notes(page), 2, 'Escape with the keyboard up: no third note');
    }

    // 3. Clear page drawing asks in the toolbar: Keep keeps, Clear clears.
    await page.getByRole('button', { name: 'Pen', exact: true }).click();
    const svg = await page.locator('svg.drawing-layer').first().boundingBox();
    await page.mouse.move(svg.x + 40, svg.y + svg.height * 0.8);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(svg.x + 40 + i * 20, svg.y + svg.height * 0.8 + i * 4);
    await page.mouse.up();
    assert.equal(await strokes(page), 1, 'a pen line');
    await page.getByRole('button', { name: 'Clear page drawing' }).click();
    await page.getByRole('button', { name: 'Keep drawing' }).click();
    assert.equal(await notes(page) + await strokes(page), 3, 'Keep: everything stays');
    await page.getByRole('button', { name: 'Clear page drawing' }).click();
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    assert.equal(await notes(page) + await strokes(page), 0, 'Clear: the page is clean');

    // 4. Layers: rename in place, and Delete layer asks in the panel.
    const layersButton = page.getByRole('button', { name: 'Layers', exact: true });
    {
      if ((await layersButton.getAttribute('aria-expanded')) === 'false') await layersButton.click();
      await page.getByRole('button', { name: 'Draw on Layer 1' }).dblclick();
      const rename = page.getByRole('textbox', { name: 'Rename Layer 1' });
      await rename.fill('Sketch');
      await rename.press('Enter');
      await page.getByRole('button', { name: 'Draw on Sketch' }).waitFor();
      await page.getByRole('button', { name: 'Add layer' }).click();
      await page.getByRole('button', { name: 'Delete Layer 2' }).click();
      await page.getByRole('button', { name: 'Keep layer' }).click();
      assert.equal(await page.getByRole('button', { name: 'Draw on Layer 2' }).count(), 1, 'Keep: the layer stays');
      await page.getByRole('button', { name: 'Delete Layer 2' }).click();
      await page.getByRole('button', { name: 'Delete layer', exact: true }).click();
      await page.getByRole('button', { name: 'Draw on Layer 2' }).waitFor({ state: 'detached' });
    }

    assert.deepEqual(dialogs, [], `the browser's own boxes opened: ${dialogs.join('; ')}`);
    console.log(`PASS (${label}): one icon and a visible name per tool; the sticky note, layer name, Delete layer and Clear page ask in PipReader, never the browser.`);
  } finally {
    await browser.close();
  }
}

try {
  await check({ width: 390, height: 844 }, 'phone 390x844');
  await check({ width: 1024, height: 1366 }, 'tablet 1024x1366');
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
