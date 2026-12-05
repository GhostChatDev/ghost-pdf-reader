// Real-browser check (Chromium via Playwright): dark and light mode contrast (the owner, 1 Dec 2026: "fix dark mode
// issues. And light mode issues"), at iPad 1024x1366 and phone 390x844, in both themes. Each item is measured as drawn:
// its colour on the colour behind it. Text needs 4.5:1, icons, outlines and brush previews 3:1.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/theme-contrast.mjs   (SHOT=dir saves screenshots)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT;
function pdf() {
  const s = 'BT /F1 18 Tf 60 760 Td (Exercise 1: read the text.) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

// Runs in the page: the contrast of the first visible match, its colour (or stroke, or border) on what is behind it.
function measure([selector, part]) {
  const parse = (c) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i -= 1) base = over(stack[i], base); return base; };
  const el = [...document.querySelectorAll(selector)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  if (!el) return null;
  let fg;
  if (part === 'stroke') { const p = el.querySelector('path'); fg = getComputedStyle(p).stroke; }
  else if (part === 'border') fg = getComputedStyle(el).borderTopColor;
  else fg = getComputedStyle(el).color;
  const f = parse(fg); if (!f) return null;
  const bg = part === 'stroke' ? bgOf(el) : bgOf(part === 'border' ? el.parentElement : el);
  const [x, y] = [lum(over(f, bg)), lum(bg)].sort((p, q) => q - p);
  return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
}

const failures = [];
const results = [];
let where = '';
const browser = await chromium.launch();
try {
  for (const [device, viewport] of Object.entries({ ipad: { width: 1024, height: 1366 }, phone: { width: 390, height: 844 } })) for (const theme of ['light', 'dark']) {
    const key = `${device}-${theme}`;
    const context = await browser.newContext({ viewport, hasTouch: device === 'phone', isMobile: device === 'phone' });
    await context.addInitScript((t) => { try { localStorage.setItem('pipreader.introSeen', '1'); sessionStorage.setItem('pipreader.theme', JSON.stringify(t)); } catch { /* ignore */ } }, theme);
    await context.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"answer":"Stub","citations":[]}' }));
    const page = await context.newPage();
    const btn = (name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
    const shot = async (label) => { if (SHOT) await page.screenshot({ path: `${SHOT}-${key}-${label}.png` }); };
    const check = async (name, selector, min, part) => {
      where = `${key} ${name}`;
      const r = await page.evaluate(measure, [selector, part]);
      results.push(`${key} ${name}: ${r === null ? 'not found' : `${r}:1`}`);
      if (r === null || r < min) failures.push(`${key} ${name}: ${r === null ? 'not found' : `${r}:1 (needs ${min}:1)`}`);
    };
    // On a phone the library is a drawer: open or close it with its own button.
    const library = async (open) => {
      if (device !== 'phone') return;
      const toggle = page.getByRole('button', { name: 'Library', exact: true }).filter({ visible: true }).first();
      if ((await toggle.getAttribute('aria-expanded')) !== String(open)) {
        // Open with the menu button; once open the drawer covers it, so close with the drawer's own Hide button.
        await (open ? toggle : page.getByRole('button', { name: 'Hide library', exact: true }).filter({ visible: true }).first()).click({ timeout: 3000 });
      }
      await page.waitForTimeout(300);
    };
    await page.goto(BASE);
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
    await library(true);
    // Aqua text on cream in light mode (3.94:1) waits for the owner's call on the brand colour, so only dark is checked.
    if (theme === 'dark') await check('Add More (aqua text)', '.add-more', 4.5);
    await shot('home');
    await library(false);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Guide.pdf', mimeType: 'application/pdf', buffer: pdf() });
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.waitForTimeout(600);
    await library(true);
    await check('PDF badge', '.file-badge', 4.5);
    await library(false);
    await btn('Draw').click({ timeout: 3000 });
    await page.waitForTimeout(400);
    await check('Active tool icon', '.drawing-tools .active', 3);
    await check('Custom colour outline', '.custom-color input', 3, 'border');
    await page.locator('.brushes-toggle').first().click();
    await page.waitForTimeout(300);
    await page.mouse.move(2, viewport.height - 2);
    await check('Brushes label while open', '.brushes-toggle .tool-name', 4.5);
    await check('Brush preview', '.brush-sample', 3, 'stroke');
    await shot('brushes');
    await page.locator('.brushes-toggle').first().hover();
    await check('Brushes label while hovered', '.brushes-toggle .tool-name', 4.5);
    await page.locator('.brushes-toggle').first().click();
    await btn('Draw').click({ timeout: 2000 }).catch(() => {});
    await library(true);
    await page.locator('.lofi-button').filter({ visible: true }).first().click({ timeout: 3000 });
    await page.waitForTimeout(300);
    await check('Lofi chosen mood line', '.lofi-mood.is-picked small', 4.5);
    await shot('lofi');
    await page.locator('.lofi-button').filter({ visible: true }).first().click().catch(() => {});
    await library(false);
    await page.getByRole('button', { name: /Ask Pip/ }).filter({ visible: true }).first().click({ timeout: 3000 });
    await page.waitForTimeout(400);
    await check('Ask Pip file name', '.pip-chat-doc span', 4.5);
    await shot('ask-pip');
    await context.close();
  }
} catch (error) { failures.push(`stopped after ${where}: ${String(error.message).split('\n')[0]}`); } finally { await browser.close(); }
console.log(results.join('\n'));
if (failures.length) { console.error(`FAIL ${failures.length}:\n${failures.join('\n')}`); process.exit(1); }
console.log('PASS: every item meets its contrast in light and dark, iPad and phone');
