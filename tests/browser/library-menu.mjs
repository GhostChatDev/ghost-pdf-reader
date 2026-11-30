// Real-browser check (Chromium via Playwright): the library opens like Claude's chat list (the owner, 30 Nov 2026:
// "remove the x button... just like Claude... the three line bar", on phone, iPad and Mac). No ✕ in the reader: a ☰ at
// the top left opens the library (a drawer from the left on a phone; on a wide screen it folds the sidebar away and
// back, remembered); Home at the top of the library goes back to the home screen. And the app itself never zooms:
// only the file does (the owner: "remove the zoom on page").
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/library-menu.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
function onePagePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const s = 'BT /F1 24 Tf 60 760 Td (A page) Tj ET';
  objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, tablet: { width: 1024, height: 768 }, desktop: { width: 1440, height: 900 } })) {
    const phone = name === 'phone';
    const context = await browser.newContext({ viewport, hasTouch: name !== 'desktop' });
    await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    const page = await context.newPage();
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Guide.pdf', mimeType: 'application/pdf', buffer: onePagePdf() });
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.waitForTimeout(600);
    if (await page.getByRole('button', { name: 'Back to the library' }).count()) failures.push(`${name}: the ✕ is still in the reader`);
    // One ☰ at the far top left: the reader's on a phone (the top bar hides while reading), the top bar's on a wide screen.
    const menu = page.locator(phone ? '.reader-bar' : '.topbar').getByRole('button', { name: 'Library' });
    const hide = page.locator('aside.library').getByRole('button', { name: 'Hide library' });
    const topLeft = async (what) => { const box = await menu.boundingBox(); if (!box || box.x > 70 || box.y > 90) failures.push(`${name}: the ☰ should be at the top left ${what} (${JSON.stringify(box)})`); };
    if (phone) await topLeft('');
    else {
      // Like Claude (the owner, 30 Nov 2026, on an iPad screenshot: "put three lines here that you can hide it and the
      // drawing or view space widens"): while the library shows, its ☰ is in the library, at the top right beside Home;
      // the bar's ☰ shows only once the library is folded away.
      const [h, home, lib] = await Promise.all([hide.boundingBox(), page.locator('aside.library').getByRole('button', { name: 'Home', exact: true }).boundingBox(), page.locator('aside.library').boundingBox()]);
      if (!h || !home || !lib || lib.x + lib.width - (h.x + h.width) > 24 || Math.abs(h.y + h.height / 2 - (home.y + home.height / 2)) > 8) failures.push(`${name}: the library's ☰ should be at its top right, beside Home (${JSON.stringify({ h, home, lib })})`);
      if (await menu.isVisible()) failures.push(`${name}: one ☰ at a time: the bar's hides while the library shows its own`);
    }
    if (!phone && (await page.locator('.reader-bar').getByRole('button', { name: 'Library' }).isVisible())) failures.push(`${name}: only one ☰ on a wide screen`);
    const library = page.locator('aside.library');
    if (phone) {
      if (await library.isVisible()) failures.push('phone: the library should start closed');
      await menu.click();
      await page.waitForTimeout(400);
      const r = await library.boundingBox();
      if (!r || r.x > 1 || r.width > viewport.width * 0.9) failures.push(`phone: the library should slide in from the left, not cover everything (${JSON.stringify(r)})`);
      await page.mouse.click(viewport.width - 16, Math.round(viewport.height / 2)); // beside the drawer: the dimmed reader
      await page.waitForTimeout(300);
      if (await library.isVisible()) failures.push('phone: tapping beside the library should close it');
      await menu.click();
    } else {
      if (!(await library.isVisible())) failures.push(`${name}: the library starts open on a wide screen`);
      const before = (await page.locator('.pdf-layout').boundingBox())?.width ?? 0;
      await hide.click();
      await page.waitForTimeout(300);
      if (await library.isVisible()) failures.push(`${name}: the library's ☰ should fold it away`);
      await topLeft('once the library is folded');
      const after = (await page.locator('.pdf-layout').boundingBox())?.width ?? 0;
      if (!(after > before + 100)) failures.push(`${name}: the reader should get the room (${before} → ${after})`);
      await page.reload();
      await page.waitForTimeout(1200);
      if (await library.isVisible()) failures.push(`${name}: the folded library should stay folded after a reload`);
      await menu.click();
      await page.waitForTimeout(300);
      if (!(await library.isVisible())) failures.push(`${name}: ☰ should bring the library back`);
    }
    await library.getByRole('button', { name: 'Home' }).click();
    await page.getByRole('heading', { name: 'Ask your PDF anything.' }).waitFor();
    // The app never zooms: ctrl + wheel outside the file does nothing, and the page can't be pinch-zoomed.
    const prevented = await page.evaluate(() => { const e = new WheelEvent('wheel', { ctrlKey: true, deltaY: -40, bubbles: true, cancelable: true }); document.querySelector('h1').dispatchEvent(e); return e.defaultPrevented; });
    if (!prevented) failures.push(`${name}: a trackpad pinch on the home screen should not zoom the app`);
    const meta = await page.evaluate(() => document.querySelector('meta[name=viewport]').content);
    if (!/maximum-scale=1/.test(meta) || !/user-scalable=no/.test(meta)) failures.push(`${name}: the app should not be pinch-zoomable (${meta})`);
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('library: ☰ like Claude (drawer on phone, folds on tablet and desktop, kept), Home from the library, the app never zooms');
