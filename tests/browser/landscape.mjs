// Real-browser check (Chromium via Playwright): PipReader works held either way (the owner, 30 Nov 2026: "it must be able
// to vertical and horizontal"). Nothing locks the turn (web app, Android and Apple apps), but sideways the layout broke:
// - a phone on its side (844 x 390): the library took a third of the width, the reader bar two rows, and with Draw open
//   the page started at 361 px of 390. Now the library is a drawer (☰), the bar one row, the dock and tools compact.
// - an iPad on its side with the library open: the page tools didn't fit their row and spilled over the bars.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/landscape.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF', 'latin1');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const open = async (context) => {
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await context.newPage();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'Sideways.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(600);
  return page;
};

const browser = await chromium.launch();
try {
  // ---- A phone on its side ----
  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const p = await open(phone);
  const library = p.locator('aside.library');
  check(!(await library.isVisible()), 'phone sideways: the library waits in a drawer, the page gets the width');
  const bar = await p.locator('.reader-bar').boundingBox();
  check(bar && bar.height <= 64, `phone sideways: the reader bar is one row (${bar && Math.round(bar.height)} px)`);
  const menu = p.locator('.reader-bar').getByRole('button', { name: 'Library' });
  check(await menu.isVisible(), 'phone sideways: ☰ is there to open the library');
  await menu.click();
  await p.waitForTimeout(400);
  check(await library.isVisible(), 'phone sideways: ☰ opens the library');
  await library.getByRole('button', { name: 'Hide library' }).click();
  await p.waitForTimeout(400);
  check(!(await library.isVisible()), 'phone sideways: its own ☰ closes it');
  await p.locator('.reader-dock').getByRole('button', { name: 'Draw' }).click();
  await p.waitForTimeout(400);
  const room = await p.evaluate(() => ({ top: document.querySelector('.pdf-stage').getBoundingClientRect().top, dock: document.querySelector('.reader-dock').getBoundingClientRect().top, slides: document.documentElement.scrollWidth > innerWidth }));
  check(room.dock - room.top >= 130, `phone sideways with Draw open: room to draw between the tools and the dock (${Math.round(room.top)} → ${Math.round(room.dock)})`);
  check(!room.slides, 'phone sideways: nothing slides sideways');
  await phone.close();

  // ---- An iPad on its side, library open ----
  const ipad = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const q = await open(ipad);
  const spill = await q.evaluate(() => {
    const row = document.querySelector('.page-toolbar').getBoundingClientRect();
    const barBottom = document.querySelector('.reader-bar').getBoundingClientRect().bottom;
    return [...document.querySelectorAll('.page-toolbar button, .page-toolbar input')].filter((el) => el.getBoundingClientRect().width).map((el) => { const r = el.getBoundingClientRect(); return { name: el.getAttribute('aria-label') || el.textContent.trim(), out: r.top < row.top - 1 || r.bottom > row.bottom + 1 || r.top < barBottom - 1 }; }).filter((x) => x.out).map((x) => x.name);
  });
  check(spill.length === 0, `iPad sideways: the page tools stay in their row (${spill.join(', ')})`);
  check(!(await q.locator('.zoom-hint').isVisible()), 'iPad: no "Ctrl + scroll" hint on a touch screen');
  await ipad.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('landscape: a phone on its side reads and draws with room (drawer library, one-row bar); an iPad on its side keeps its tools in their row');
