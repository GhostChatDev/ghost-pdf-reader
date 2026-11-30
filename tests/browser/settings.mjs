// Real-browser check (Chromium via Playwright): PipReader's Settings (the owner, 30 Nov 2026). The page opens from the
// library and from More, its rows line up, every switch is kept after a reload, and the switches really change things:
// real touches on a phone (Chrome's own touch input, so both the pinch and the drawing engine see them) show two fingers
// moving the page by default and drawing two lines when that's off, a two-finger tap undoing, pinch zoom turning off;
// on a desktop, Editing tools off hides Draw, Sepia tints the page, and tapping the edges turns pages.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/settings.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
function pdf(n) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`];
  for (let i = 0; i < n; i += 1) {
    const lines = Array.from({ length: 30 }, (_, j) => `BT /F1 12 Tf 40 ${800 - j * 24} Td (Page ${i + 1} line ${j + 1}) Tj ET`).join('\n');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + n * 2} 0 R >> >> >>`, `<< /Length ${lines.length} >>\nstream\n${lines}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const open = async (page, n = 1) => {
  await page.locator('input[type=file]').first().setInputFiles({ name: `doc-${n}.pdf`, mimeType: 'application/pdf', buffer: pdf(n) });
  await page.locator('.pdf-stage canvas').first().waitFor();
  await page.waitForTimeout(700);
};
const zoomOf = (page) => page.evaluate(() => Number(document.querySelector('.zoom-controls span').textContent.replace('%', '')));
const marks = (page) => page.evaluate(() => document.querySelectorAll('.drawing-layer g[data-tool]').length);
const switchOf = (page, name) => page.getByRole('switch', { name });

const browser = await chromium.launch();
try {
  // ---- Desktop ----
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await desk.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await desk.newPage();
  await page.goto(BASE);
  await page.locator('aside.library').getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.waitFor();
  check((await dialog.getByRole('switch').count()) === 16, `16 switches (15 settings and Dark mode), got ${await dialog.getByRole('switch').count()}`);
  check((await dialog.getByRole('radio').count()) === 3, 'White, Sepia and Night');
  for (const group of ['Appearance', 'Drawing', 'Canvas and files', 'Reading', 'Listening']) check(await dialog.getByRole('heading', { name: group }).isVisible(), `a ${group} group`);
  // Aligned: every switch ends at the same right edge, every label starts at the same left edge.
  const edges = await page.evaluate(() => ({
    right: [...document.querySelectorAll('.settings-switch')].map((s) => Math.round(s.getBoundingClientRect().right)),
    left: [...document.querySelectorAll('.settings-text')].map((s) => Math.round(s.getBoundingClientRect().left)),
  }));
  check(new Set(edges.right).size === 1, `the switches line up on the right (${[...new Set(edges.right)]})`);
  check(new Set(edges.left).size === 1, `the labels line up on the left (${[...new Set(edges.left)]})`);
  await switchOf(page, 'Editing tools').click();
  check((await switchOf(page, 'Editing tools').getAttribute('aria-checked')) === 'false', 'Editing tools turned off');
  await switchOf(page, 'Tap the edges to turn pages').click();
  await dialog.getByRole('radio', { name: 'Sepia' }).click();
  await switchOf(page, 'Dark mode').click();
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'Dark mode from Settings');
  await switchOf(page, 'Dark mode').click();
  await page.keyboard.press('Escape');
  check(!(await dialog.isVisible()), 'Escape closes Settings');
  await page.reload();
  await open(page, 3);
  check(!(await page.getByRole('button', { name: 'Draw', exact: true }).isVisible()), 'Editing tools off: no Draw button');
  check(await page.locator('.app-shell.tone-sepia').count() === 1, 'Sepia kept after a reload');
  const filter = await page.evaluate(() => getComputedStyle(document.querySelector('.pdf-stage canvas')).filter);
  check(/sepia/.test(filter), `the page is tinted sepia (${filter})`);
  const layout = await page.locator('.pdf-layout').boundingBox();
  const badge = async () => (await page.locator('.reader-bar .page-badge').textContent())?.trim();
  await page.mouse.click(layout.x + layout.width * 0.92, layout.y + layout.height * 0.5);
  await page.waitForTimeout(500);
  check((await badge()) === 'P. 2', `a tap on the right edge turns forward (${await badge()})`);
  await page.mouse.click(layout.x + layout.width * 0.5, layout.y + layout.height * 0.5);
  await page.waitForTimeout(300);
  check((await badge()) === 'P. 2', 'a tap in the middle does nothing');
  await page.mouse.click(layout.x + layout.width * 0.08, layout.y + layout.height * 0.5);
  await page.waitForTimeout(500);
  check((await badge()) === 'P. 1', `a tap on the left edge turns back (${await badge()})`);
  await page.locator('.document-actions').getByRole('button', { name: 'Settings' }).click(); // a desktop shows these in the bar
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Reset to defaults' }).click();
  check((await switchOf(page, 'Editing tools').getAttribute('aria-checked')) === 'true', 'Reset turns Editing tools back on');
  await dialog.getByRole('button', { name: 'Done' }).click();
  check(await page.getByRole('button', { name: 'Draw', exact: true }).isVisible(), 'and Draw is back');
  await desk.close();

  // ---- Phone, real touches ----
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await phone.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const p = await phone.newPage();
  const cdp = await phone.newCDPSession(p);
  await p.goto(BASE);
  await open(p, 1);
  // Two fingers from (ax, y) and (bx, y) to (ax2, y + dy) and (bx2, y + dy), in 8 steps.
  const fingers = async ({ ax, bx, ax2 = ax, bx2 = bx, dy = 0, steps = 8, hold = 16 }) => {
    // On the page where it shows between the bars and tools above and the dock below (after a zoom the page's top can
    // be scrolled away): say so if something else is there.
    const y = await p.evaluate(() => {
      const stage = document.querySelector('.pdf-stage').getBoundingClientRect();
      const above = Math.max(0, ...[...document.querySelectorAll('.topbar, .reader-bar, .drawing-toolbar, .export-actions')].map((el) => el.getBoundingClientRect()).filter((r) => r.height && r.top < innerHeight / 2 + 200).map((r) => r.bottom));
      const below = document.querySelector('.reader-dock')?.getBoundingClientRect().top ?? innerHeight;
      return Math.round((Math.max(stage.top, above) + Math.min(stage.bottom, below)) / 2 - 70);
    });
    const under = await p.evaluate(({ xs, y }) => xs.map((x) => document.elementFromPoint(x, y)?.closest('.pdf-stage') ? '' : (document.elementFromPoint(x, y)?.className || 'nothing')), { xs: [ax, bx, ax2, bx2], y });
    if (under.some(Boolean)) failures.push(`the fingers would land on ${under.filter(Boolean).join(', ')}, not the page`);
    const at = (k) => [{ x: Math.round(ax + (ax2 - ax) * k), y: Math.round(y + dy * k), id: 1 }, { x: Math.round(bx + (bx2 - bx) * k), y: Math.round(y + dy * k), id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= steps; i += 1) { await p.waitForTimeout(hold); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / steps) }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(900);
  };
  await p.locator('.reader-dock').getByRole('button', { name: 'Draw' }).click();
  await p.getByRole('button', { name: 'Pen', exact: true }).click();
  const z0 = await zoomOf(p);
  await fingers({ ax: 120, bx: 260, dy: 140 });
  check((await marks(p)) === 0, `default: two fingers move the page and draw nothing (${await marks(p)} marks)`);
  await fingers({ ax: 170, bx: 220, ax2: 80, bx2: 310 });
  const z1 = await zoomOf(p);
  check(z1 > z0, `default: two fingers zoom while drawing (${z0}% → ${z1}%)`);
  // Turn two fingers off (Settings from More).
  await p.locator('.reader-more').click();
  await p.locator('.document-actions').getByRole('button', { name: 'Settings' }).click();
  const dlg = p.getByRole('dialog', { name: 'Settings' });
  await dlg.waitFor();
  const box = await dlg.boundingBox();
  check(Math.round(box.width) === 390 && Math.round(box.x) === 0, `Settings fills a phone screen (${JSON.stringify(box)})`);
  check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing slides sideways');
  await switchOf(p, 'Two fingers move and zoom the page').click();
  await dlg.getByRole('button', { name: 'Done' }).click();
  await fingers({ ax: 120, bx: 260, dy: 140 });
  check((await marks(p)) === 2, `off: two fingers draw two lines (${await marks(p)} marks)`);
  check((await zoomOf(p)) === z1, 'off: the page did not zoom');
  await fingers({ ax: 170, bx: 220, ax2: 80, bx2: 310 });
  check((await zoomOf(p)) === z1, `off: spreading two fingers draws, never zooms (${await zoomOf(p)}%)`);
  const before = await marks(p);
  await fingers({ ax: 150, bx: 250, steps: 1, hold: 60 }); // a quick tap with two fingers
  check((await marks(p)) === before - 1, `a two-finger tap undoes the last line (${before} → ${await marks(p)})`);
  // Pinch zoom off: no zoom even with the drawing tools away.
  await p.locator('.reader-dock').getByRole('button', { name: 'Draw' }).click();
  await p.locator('.reader-more').click();
  await p.locator('.document-actions').getByRole('button', { name: 'Settings' }).click();
  await dlg.waitFor();
  await switchOf(p, 'Pinch to zoom files').click();
  await dlg.getByRole('button', { name: 'Done' }).click();
  const z2 = await zoomOf(p);
  await fingers({ ax: 170, bx: 220, ax2: 60, bx2: 330 });
  check((await zoomOf(p)) === z2, `pinch zoom off: the page keeps its zoom (${z2}% → ${await zoomOf(p)}%)`);
  await phone.close();
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('settings: opens from the library and More, lines up, kept after a reload; two fingers move or draw, tap to undo, pinch off, Editing tools, Sepia, tap the edges');
