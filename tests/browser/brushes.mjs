// Real-browser check (Chromium via Playwright): PipReader's own brushes and the pen's hover (the owner, 30 Nov 2026:
// "all samsung pen features put it on pipreader", "add samsung brush in the list of draw... or make our own brush", "add
// iphone brush too for ipad users"). The brush library opens from the drawing tools; each brush draws its own way (a
// fountain pen tapers, calligraphy is thick across its nib and thin along it, monoline is even, watercolour and airbrush
// are soft, crayon is grainy); they export; and a pen hovering over the page shows where and how big it will draw (like
// S Pen's hover), which a finger never does. On a phone the library fits the screen.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/brushes.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF', 'latin1');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const open = async (page) => {
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'art.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(600);
};
const pick = async (page, label) => {
  await page.getByRole('button', { name: 'More brushes' }).click();
  await page.locator('.brush-library').getByRole('button', { name: new RegExp(`^${label}`) }).click();
};
// A line with the mouse from (x1,y1) to (x2,y2) on the page, in screen pixels from its top left, slowly (16 steps).
const line = async (page, [x1, y1], [x2, y2], steps = 16) => {
  const b = await page.locator('svg.drawing-layer').boundingBox();
  if (b.y + Math.max(y1, y2) > (page.viewportSize()?.height ?? 900) - 10) throw new Error(`the line would start off screen (page top at ${Math.round(b.y)})`);
  await page.mouse.move(b.x + x1, b.y + y1); await page.mouse.down();
  for (let i = 1; i <= steps; i += 1) await page.mouse.move(b.x + x1 + ((x2 - x1) * i) / steps, b.y + y1 + ((y2 - y1) * i) / steps);
  await page.mouse.up();
  await page.waitForTimeout(150);
};
const last = (page, tool) => page.evaluate((tool) => {
  const groups = [...document.querySelectorAll(`svg.drawing-layer g[data-tool="${tool}"]`)];
  const g = groups[groups.length - 1];
  if (!g) return null;
  const widths = [...g.querySelectorAll('path')].map((p) => Number(p.getAttribute('stroke-width')));
  const filterRef = (g.getAttribute('filter') || g.querySelector('[filter]')?.getAttribute('filter') || '').match(/#([^)]+)/)?.[1];
  const filter = filterRef ? document.getElementById(filterRef) : null;
  return { widths, prims: filter ? [...filter.children].map((c) => c.tagName) : [], opacity: Number(g.getAttribute('opacity') ?? 1) };
}, tool);

const browser = await chromium.launch();
try {
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await desk.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await desk.newPage();
  await open(page);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('button', { name: 'More brushes' }).click();
  const names = await page.locator('.brush-library button strong').allTextContents();
  check(JSON.stringify(names) === JSON.stringify(['Fountain pen', 'Calligraphy', 'Watercolour', 'Crayon', 'Airbrush', 'Monoline']), `the brush library lists our six brushes (${names})`);
  check(await page.locator('.brush-library svg.brush-sample').count() === 6, 'each with a sample stroke');
  await page.getByRole('button', { name: 'More brushes' }).click();

  await pick(page, 'Fountain pen');
  check((await page.getByRole('button', { name: 'More brushes' }).getAttribute('aria-pressed')) === 'true', 'the brushes button shows a library brush is in hand');
  await line(page, [80, 40], [380, 40]);
  const f = await last(page, 'fountain');
  check(f && Math.max(...f.widths) > Math.min(...f.widths) * 1.5, `fountain pen: tapered ends (${f?.widths})`);

  await pick(page, 'Calligraphy');
  await line(page, [80, 70], [160, 150], 8); // down-right: along the 45-degree nib
  const along = await last(page, 'calligraphy');
  await line(page, [220, 150], [300, 70], 8); // up-right: across it
  const across = await last(page, 'calligraphy');
  check(along && across && Math.max(...across.widths) > Math.max(...along.widths) * 2, `calligraphy: thick across the nib, thin along it (${across?.widths[2]} vs ${along?.widths[2]})`);

  await pick(page, 'Monoline');
  await line(page, [80, 180], [380, 190]);
  const m = await last(page, 'monoline');
  check(m && new Set(m.widths).size === 1, `monoline: one even width (${m && [...new Set(m.widths)]})`);

  for (const [label, tool, prim] of [['Watercolour', 'watercolor', 'feGaussianBlur'], ['Airbrush', 'airbrush', 'feGaussianBlur'], ['Crayon', 'crayon', 'feTurbulence']]) {
    await pick(page, label);
    await line(page, [80, 220 + names.indexOf(label) * 25], [380, 230 + names.indexOf(label) * 25]);
    const s = await last(page, tool);
    check(s && s.prims.includes(prim), `${label}: drawn with its texture (${s?.prims})`);
  }
  const wc = await last(page, 'watercolor');
  check(wc && wc.opacity < 0.6, `watercolour is see-through (${wc?.opacity})`);

  // They export: the PNG of the page with every brush on it.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save page as PNG' }).click()]);
  const bytes = (await download.createReadStream()) ? (await (await import('node:fs/promises')).readFile(await download.path())).length : 0;
  check(bytes > 2000, `the page saves as a PNG with the brushes (${bytes} bytes)`);
  check(!(await page.locator('.reader-status').count()), 'no drawing error on the page');

  // A pen hovering over the page shows where and how big it will draw; a finger never does.
  const hover = (type, x, y, extra = {}) => page.evaluate(({ type, x, y, extra }) => {
    const svg = document.querySelector('svg.drawing-layer');
    const r = svg.getBoundingClientRect();
    svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 9, pointerType: type, pressure: 0, buttons: 0, clientX: r.left + x, clientY: r.top + y, ...extra }));
  }, { type, x, y, extra });
  await hover('pen', 200, 120);
  await page.waitForTimeout(100);
  const ring = await page.locator('svg.drawing-layer .brush-hover').boundingBox();
  const svgBox = await page.locator('svg.drawing-layer').boundingBox();
  check(ring && Math.abs(ring.x + ring.width / 2 - (svgBox.x + 200)) < 3 && Math.abs(ring.y + ring.height / 2 - (svgBox.y + 120)) < 3, `a hovering pen shows a ring where it will draw (${JSON.stringify(ring)})`);
  await page.evaluate(() => document.querySelector('svg.drawing-layer').dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerId: 9, pointerType: 'pen', relatedTarget: document.body })));
  await page.waitForTimeout(100);
  check(await page.locator('svg.drawing-layer .brush-hover').count() === 0, 'the ring goes when the pen leaves');
  await hover('touch', 200, 120);
  await page.waitForTimeout(100);
  check(await page.locator('svg.drawing-layer .brush-hover').count() === 0, 'a finger shows no ring');
  await desk.close();

  // ---- Phone: the library fits the screen ----
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await phone.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const p = await phone.newPage();
  await open(p);
  await p.locator('.reader-dock').getByRole('button', { name: 'Draw' }).click();
  await p.getByRole('button', { name: 'More brushes' }).click();
  const fit = await p.evaluate(() => ({ slides: document.documentElement.scrollWidth > window.innerWidth, right: Math.max(...[...document.querySelectorAll('.brush-library button')].map((b) => b.getBoundingClientRect().right)) }));
  check(!fit.slides && fit.right <= 390, `phone: the brush library fits the screen (${JSON.stringify(fit)})`);
  await phone.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('brushes: the library of six, each drawing its own way, exported; a hovering pen shows its ring, a finger never; fits a phone');
