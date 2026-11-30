// Real-browser check (Chromium via Playwright): things line up (the owner, 30 Nov 2026: "make the text and design align
// well"). Found on screenshots of the whole app:
// - iPad portrait (820 px): the library showed as a sidebar, ☰ opened a second copy of it as a drawer on top, and the
//   phone dock (Pages, Search, Draw, Listen) ran across the sidebar and hid its Settings and Privacy links. Now an iPad
//   in portrait works like one in landscape and a Mac: ☰ folds the sidebar away and back, and the dock stays beside it.
// - A phone's home screen: the top bar broke into two rows, "Open PDF" alone on the second, because of a search button
//   that does nothing until a file is open. It's one row now.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/align.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF', 'latin1');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const browser = await chromium.launch();
try {
  // ---- iPad portrait ----
  const ipad = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  await ipad.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await ipad.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'Guide.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(600);
  const library = page.locator('aside.library');
  check(await library.isVisible(), 'iPad: the library starts open beside the page');
  const lib = await library.boundingBox();
  const dock = await page.locator('.reader-dock').boundingBox();
  check(dock && lib && dock.x >= lib.x + lib.width - 1, `iPad: the dock sits beside the library, not over it (library ends at ${lib && Math.round(lib.x + lib.width)}, dock starts at ${dock && Math.round(dock.x)})`);
  const privacy = await page.getByRole('button', { name: /Privacy, plainly explained/ }).boundingBox();
  check(privacy && dock && (privacy.x + privacy.width <= dock.x || privacy.y + privacy.height <= dock.y), 'iPad: nothing covers the library\'s Privacy link');
  // The owner, on this iPad screenshot: "put three lines here that you can hide it and the drawing or view space
  // widens": the library's own ☰ at its top right, beside Home; the reader bar's ☰ only once it's folded.
  const barMenu = page.locator('.reader-bar').getByRole('button', { name: 'Library' });
  const hide = library.getByRole('button', { name: 'Hide library' });
  const [h, home] = await Promise.all([hide.boundingBox(), library.getByRole('button', { name: 'Home', exact: true }).boundingBox()]);
  check(h && home && lib.x + lib.width - (h.x + h.width) <= 24 && Math.abs(h.y + h.height / 2 - (home.y + home.height / 2)) <= 8, `iPad: the library's ☰ is at its top right, beside Home (${JSON.stringify({ h, home })})`);
  check(!(await barMenu.isVisible()), 'iPad: one ☰ at a time: the reader bar\'s hides while the library shows its own');
  const before = (await page.locator('.pdf-layout').boundingBox())?.width ?? 0;
  await hide.click();
  await page.waitForTimeout(400);
  check(!(await library.isVisible()), 'iPad: the library\'s ☰ folds it away (no second copy as a drawer)');
  check(await barMenu.isVisible(), 'iPad: once folded, the reader bar\'s ☰ brings it back');
  const after = (await page.locator('.pdf-layout').boundingBox())?.width ?? 0;
  check(after > before + 100, `iPad: the page gets the room (${Math.round(before)} → ${Math.round(after)})`);
  const wideDock = await page.locator('.reader-dock').boundingBox();
  check(wideDock && wideDock.x <= 20, `iPad: with the library folded the dock spans the screen again (${wideDock && Math.round(wideDock.x)})`);
  await page.reload();
  await page.locator('aside.library .file-open, .continue-card button, .file-open').first().waitFor({ state: 'attached' });
  check(!(await library.isVisible()), 'iPad: folded stays folded after a reload');
  await ipad.close();

  // ---- A phone's home screen ----
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await phone.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const p = await phone.newPage();
  await p.goto(BASE);
  await p.getByRole('heading', { name: 'Ask your PDF anything.' }).waitFor();
  const rows = await p.evaluate(() => {
    const top = (s) => document.querySelector(s)?.getBoundingClientRect();
    return { menu: top('.topbar .library-toggle'), brand: top('.topbar .brand'), open: top('.topbar .top-open'), bar: top('.topbar') };
  });
  check(Math.abs(rows.open.top + rows.open.height / 2 - (rows.brand.top + rows.brand.height / 2)) < 8, `phone home: "Open PDF" sits on the same row as the logo (logo middle ${Math.round(rows.brand.top + rows.brand.height / 2)}, Open PDF middle ${Math.round(rows.open.top + rows.open.height / 2)})`);
  check(rows.bar.height <= 76, `phone home: the top bar is one row (${Math.round(rows.bar.height)} px)`);
  check(rows.menu.left < rows.brand.left && rows.open.right <= 390 - 8, 'phone home: ☰ on the left, Open PDF on the right, inside the screen');
  await phone.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('align: on an iPad in portrait ☰ folds the library and the dock sits beside it; a phone\'s home top bar is one row');
