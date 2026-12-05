// Real-browser check (Chromium via Playwright), on a phone (390x844) and a tablet (1024x1366): the pen's side button is
// followed while the pen is down. Pen events come from Chrome's own input (DevTools Input.dispatchMouseEvent with
// pointerType "pen", pressure and tilt), as a pen's driver sends them: press the button mid-line and the pen rubs out
// from there (the line so far stays), let go and it draws again; the button held from the touch erases; the browser's
// menu never opens on the drawing layer; with "Pen side button erases" off the button changes nothing. The eraser end
// (buttons 32) can't be sent through DevTools, so it is a PointerEvent from the page.
// Run: npm run build && npx vite preview --host 127.0.0.1 --port 4173 & APP_URL=http://127.0.0.1:4173/ node tests/browser/s-pen-button.mjs
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const picture = await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#f6efe2' } }).png().toBuffer();
const strokes = (page) => page.locator('svg.drawing-layer g[data-tool]').count();
// Each line on the page: 'across' (wider than tall) or 'down', as drawn by the pen.
const lines = (page) => page.locator('svg.drawing-layer g[data-tool]').evaluateAll((gs) => gs.map((g) => { const b = g.getBBox(); return `${b.width > b.height ? 'across' : 'down'}${g.getAttribute('data-pointer-type') === 'pen' ? '' : ' (not the pen)'}`; }));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(viewport, settings) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: viewport.width < 800 });
  await context.addInitScript((s) => { try { localStorage.setItem('pipreader.introSeen', '1'); if (s) localStorage.setItem('pipreader.settings', JSON.stringify(s)); } catch { /* ignore */ } }, settings);
  const page = await context.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: picture });
  await page.locator('svg.drawing-layer').first().waitFor();
  await page.locator('.reader-dock, body').getByRole('button', { name: 'Draw', exact: true }).first().click();
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  // Every contextmenu on the page, and whether PipReader kept the browser's menu shut.
  await page.evaluate(() => { window.menus = []; window.addEventListener('contextmenu', (e) => window.menus.push({ prevented: e.defaultPrevented, on: e.target.closest?.('svg.drawing-layer') ? 'drawing' : 'other' })); });
  const cdp = await context.newCDPSession(page);
  const box = await page.locator('svg.drawing-layer').first().boundingBox();
  const at = (fx, fy) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });
  // A pen stroke: [fx, fy, buttons] per step, the first touches, then it lifts. buttons 2: the side button.
  async function pen(steps, gap = 50) {
    const send = (type, [fx, fy, buttons], extra = {}) => cdp.send('Input.dispatchMouseEvent', { type, ...at(fx, fy), pointerType: 'pen', force: buttons ? 0.6 : 0, tiltX: 25, tiltY: -10, buttons, ...extra });
    await send('mouseMoved', [steps[0][0], steps[0][1] - 0.02, 0]); // hovering just above
    await send('mousePressed', steps[0], { button: steps[0][2] & 2 ? 'right' : 'left', clickCount: 1 });
    for (const step of steps.slice(1)) { await pause(gap); await send('mouseMoved', step); }
    await pause(gap);
    const last = steps[steps.length - 1];
    await send('mouseReleased', [last[0], last[1], 0], { button: last[2] & 2 && !(last[2] & 1) ? 'right' : 'left', clickCount: 1 });
    await pause(150);
  }
  const across = (fy, buttons = 1) => Array.from({ length: 17 }, (_, i) => [0.1 + i * 0.05, fy, buttons]); // a line across, a point every 5%
  return { browser, page, pen, across, cdp };
}

async function check(viewport, label) {
  const { browser, page, pen, across } = await open(viewport);
  try {
    // A line across the page (A), then a line down the middle: drawn, then the side button pressed as it crosses A
    // (A is rubbed out, the line so far stays), then let go (the pen draws on, a new line).
    await pen(across(0.4));
    assert.equal(await strokes(page), 1, 'line A');
    await pen([[0.5, 0.1, 1], [0.5, 0.15, 1], [0.5, 0.2, 1], [0.5, 0.25, 1], [0.5, 0.32, 3], [0.5, 0.4, 3], [0.5, 0.48, 3], [0.5, 0.55, 1], [0.5, 0.6, 1], [0.5, 0.65, 1], [0.5, 0.7, 1]]);
    assert.deepEqual(await lines(page), ['down', 'down'], 'A rubbed out; the line before the button and the new line after it stay');

    // The side button held from the touch: it erases though the Pen is picked.
    await pen(across(0.6));
    assert.deepEqual(await lines(page), ['down', 'down', 'across']);
    await pen([[0.2, 0.52, 2], [0.2, 0.56, 2], [0.2, 0.6, 2], [0.2, 0.64, 2]]);
    assert.deepEqual(await lines(page), ['down', 'down'], 'the button held from the touch rubs the line out');
    const menus = await page.evaluate(() => window.menus);
    assert.ok(menus.some((m) => m.on === 'drawing'), 'the side button at the touch asked for the browser\'s menu');
    assert.ok(menus.every((m) => m.on !== 'drawing' || m.prevented), `the browser's menu never opens on the drawing layer (${JSON.stringify(menus)})`);

    // The eraser end, turned mid-line (buttons 32): a PointerEvent from the page, as DevTools can't send it.
    await pen(across(0.3));
    const erased = await page.evaluate(async () => {
      const svg = document.querySelector('svg.drawing-layer');
      const b = svg.getBoundingClientRect();
      const fire = (type, fy, buttons) => svg.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 21, pointerType: 'pen', isPrimary: true, pressure: buttons ? 0.6 : 0, buttons, clientX: b.left + b.width * 0.8, clientY: b.top + b.height * fy }));
      const before = svg.querySelectorAll('g[data-tool]').length;
      fire('pointerdown', 0.2, 1);
      for (const [fy, buttons] of [[0.24, 1], [0.27, 32], [0.3, 32], [0.33, 32]]) { await new Promise((r) => setTimeout(r, 60)); fire('pointermove', fy, buttons); }
      fire('pointerup', 0.33, 0);
      await new Promise((r) => setTimeout(r, 150));
      return { before, after: svg.querySelectorAll('g[data-tool]').length };
    });
    assert.deepEqual(erased, { before: 3, after: 2 }, 'the eraser end turned a moment after the touch rubbed out the line it crossed, and left no dab');
    console.log(`PASS (${label}): the side button erases from the moment it is pressed and the pen draws again once it is let go; held from the touch it erases; the eraser end too; no browser menu on the drawing layer.`);
  } finally {
    await browser.close();
  }
}

async function settingOff(viewport) {
  const { browser, page, pen, across } = await open(viewport, { sideButtonErases: false });
  try {
    await pen(across(0.4));
    await pen([[0.5, 0.1, 1], [0.5, 0.15, 1], [0.5, 0.2, 1], [0.5, 0.25, 1], [0.5, 0.32, 3], [0.5, 0.4, 3], [0.5, 0.48, 3]]);
    assert.deepEqual(await lines(page), ['across', 'down'], 'with "Pen side button erases" off, the button draws on and A stays');
    console.log('PASS: with "Pen side button erases" off, the side button changes nothing.');
  } finally {
    await browser.close();
  }
}

try {
  await check({ width: 390, height: 844 }, 'phone 390x844');
  await check({ width: 1024, height: 1366 }, 'tablet 1024x1366');
  await settingOff({ width: 390, height: 844 });
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
