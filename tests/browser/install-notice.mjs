// Real-browser check (Chromium via Playwright) of the "Install PipReader" notice (src/components/InstallPrompt.tsx).
// It comes after the page settles, never on the first paint; the browser's install prompt fired on the welcome screen
// still works in the library (it fires once per page load); Install opens it; "Not now" lasts 14 days; iPhone Safari
// gets the Share steps; while reading on a phone it sits above the dock; never inside a frame or the Android app.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/install-notice.mjs
// SHOTS=<folder> also saves screenshots.
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOTS = process.env.SHOTS;
const PIXEL = devices['Pixel 7'];
const IPHONE = { ...devices['iPhone 13'], defaultBrowserType: undefined };
const fire = () => {
  const e = new Event('beforeinstallprompt', { cancelable: true });
  e.prompt = async () => { window.__prompted = (window.__prompted || 0) + 1; };
  e.userChoice = Promise.resolve({ outcome: 'accepted' });
  window.dispatchEvent(e);
};
const NOTICE = '[aria-label="Install PipReader"]';
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }; // after its fade-in
const skipIntro = () => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } };
function onePagePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const s = 'BT /F1 18 Tf 30 300 Td (Hello) Tj ET';
  objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const browser = await chromium.launch();
const passed = [];
try {
  // 1. Android, first visit: the prompt comes on the welcome screen; the notice waits, survives Get Started, and installs.
  {
    const context = await browser.newContext(PIXEL);
    const page = await context.newPage();
    await page.goto(BASE);
    await page.evaluate(fire);
    assert.equal(await page.locator(NOTICE).count(), 0, 'not on the first paint');
    await page.locator(NOTICE).waitFor({ timeout: 6000 });
    await page.getByRole('button', { name: 'Get Started' }).click();
    await page.locator(NOTICE).getByRole('button', { name: 'Install' }).waitFor({ timeout: 2000 });
    assert.match(await page.locator(NOTICE).innerText(), /Install PipReader\s*— opens full screen and works offline/);
    await shot(page, 'pip-android-library');
    let reached = false;
    for (let i = 0; i < 40 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate((sel) => Boolean(document.activeElement?.closest(sel)), NOTICE);
    }
    assert.ok(reached, 'Tab reaches the notice');
    await page.locator(NOTICE).getByRole('button', { name: 'Install' }).click();
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__prompted), 1, 'Install opens the browser\'s prompt once');
    assert.equal(await page.locator(NOTICE).count(), 0, 'and the notice goes');
    passed.push('Android: after the page settles, kept from the welcome screen to the library, Tab reaches it, Install opens the prompt');
    await context.close();
  }
  // 2. Dark theme; "Not now" remembers for 14 days, also after a reload.
  {
    const context = await browser.newContext(PIXEL);
    await context.addInitScript(skipIntro);
    await context.addInitScript(() => { try { sessionStorage.setItem('pipreader.theme', '"dark"'); } catch { /* ignore */ } });
    const page = await context.newPage();
    await page.goto(BASE);
    await page.evaluate(fire);
    await page.locator(NOTICE).waitFor({ timeout: 6000 });
    const look = await page.locator(NOTICE).evaluate((el) => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(el).backgroundColor }));
    assert.equal(look.theme, 'dark');
    assert.equal(look.bg, 'rgb(36, 41, 40)', 'the dark surface colour');
    await shot(page, 'pip-android-dark');
    await page.locator(NOTICE).getByRole('button', { name: 'Not now' }).click();
    assert.equal(await page.locator(NOTICE).count(), 0);
    const days = await page.evaluate(() => (Number(localStorage.getItem('pipreader.installNoticeSnoozedUntil')) - Date.now()) / 86400000);
    assert.ok(days > 13.9 && days <= 14, `remembered for ${days} days`);
    await page.reload();
    await page.evaluate(fire);
    await page.waitForTimeout(3500);
    assert.equal(await page.locator(NOTICE).count(), 0, 'still hidden after a reload');
    passed.push('Dark theme surface; Not now hides it for 14 days, also after a reload');
    await context.close();
  }
  // 3. iPhone Safari: the Share steps and no Install button; reading a PDF, it sits above the dock.
  {
    const context = await browser.newContext(IPHONE);
    await context.addInitScript(skipIntro);
    const page = await context.newPage();
    await page.goto(BASE);
    await page.locator(NOTICE).waitFor({ timeout: 6000 });
    assert.match(await page.locator(NOTICE).innerText(), /Install: tap Share\s*, then Add to Home Screen/);
    assert.equal(await page.locator(NOTICE).getByRole('button', { name: 'Install' }).count(), 0);
    await shot(page, 'pip-iphone-home');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'hello.pdf', mimeType: 'application/pdf', buffer: onePagePdf() });
    await page.locator('.reader-dock').waitFor();
    await page.waitForTimeout(500);
    const notice = await page.locator(NOTICE).boundingBox();
    const dock = await page.locator('.reader-dock').boundingBox();
    assert.ok(notice.y + notice.height <= dock.y, `the notice (bottom ${notice.y + notice.height}) stays above the dock (top ${dock.y})`);
    assert.ok(notice.x >= 0 && notice.x + notice.width <= page.viewportSize().width, 'inside the screen');
    await shot(page, 'pip-iphone-reading');
    passed.push('iPhone: Share steps, no Install button; while reading it stays above the dock');
    await context.close();
  }
  // 4. Never inside a frame (PipReader inside Ghost Chat at ghostchat.tech/reader) or the Android app.
  {
    const context = await browser.newContext(IPHONE);
    await context.addInitScript(skipIntro);
    const page = await context.newPage();
    await page.setContent(`<iframe src="${BASE}" style="width:390px;height:700px;border:0"></iframe>`);
    await page.waitForTimeout(4500);
    const frame = page.frames().find((f) => f.url().startsWith(BASE));
    assert.ok(frame, 'the reader loaded in the frame');
    assert.equal(await frame.locator(NOTICE).count(), 0, 'no notice inside a frame');
    // The Android app's address (https://appassets.androidplatform.net), answered from this preview.
    const appContext = await browser.newContext({ ...PIXEL, serviceWorkers: 'block' });
    await appContext.addInitScript(skipIntro);
    await appContext.route('https://appassets.androidplatform.net/**', async (route) => {
      const url = new URL(route.request().url());
      const res = await fetch(new URL(url.pathname.slice(1) + url.search, BASE));
      await route.fulfill({ status: res.status, headers: { 'content-type': res.headers.get('content-type') || 'text/plain' }, body: Buffer.from(await res.arrayBuffer()) });
    });
    const app = await appContext.newPage();
    await app.goto('https://appassets.androidplatform.net/');
    await app.evaluate(fire);
    await app.waitForTimeout(4000);
    assert.equal(await app.locator('.app-shell').count(), 1, 'the reader loaded at the app address');
    assert.equal(await app.locator(NOTICE).count(), 0, 'no notice inside the Android app');
    passed.push('No notice inside a frame or at the Android app\'s address');
    await appContext.close();
    await context.close();
  }
  console.log(`PASS: the install notice (${passed.length} checks):\n- ${passed.join('\n- ')}`);
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
