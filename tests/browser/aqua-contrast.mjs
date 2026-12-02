// Real-browser check (Chromium via Playwright): PipReader's aqua is readable (the owner, 1 Dec 2026: "fix dark mode
// issues. And light mode issues"), at iPad 1024x1366 and phone 390x844, light and dark. White text on aqua buttons and
// aqua text on cream are measured as drawn, and each needs 4.5:1. The old aqua #0E8A7D gave 4.24:1 and 3.80-4.17:1.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/aqua-contrast.mjs   (SHOT=dir saves screenshots)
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

// Runs in the page: the contrast of the first visible match's text colour on what is drawn behind it.
function measure(selector) {
  const parse = (c) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i -= 1) base = over(stack[i], base); return base; };
  const el = [...document.querySelectorAll(selector)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  if (!el) return null;
  const bg = bgOf(el);
  const [x, y] = [lum(over(parse(getComputedStyle(el).color), bg)), lum(bg)].sort((p, q) => q - p);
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
    const page = await context.newPage();
    const shot = async (label) => { if (SHOT) await page.screenshot({ path: `${SHOT}-${key}-${label}.png` }); };
    const check = async (name, selector) => {
      where = `${key} ${name}`;
      const r = await page.evaluate(measure, selector);
      results.push(`${key} ${name}: ${r === null ? 'not found' : `${r}:1`}`);
      if (r === null || r < 4.5) failures.push(`${key} ${name}: ${r === null ? 'not found' : `${r}:1 (needs 4.5:1)`}`);
    };
    const library = async (open) => {
      if (device !== 'phone') return;
      const toggle = page.getByRole('button', { name: 'Library', exact: true }).filter({ visible: true }).first();
      if ((await toggle.getAttribute('aria-expanded')) !== String(open)) {
        await (open ? toggle : page.getByRole('button', { name: 'Hide library', exact: true }).filter({ visible: true }).first()).click({ timeout: 3000 });
      }
      await page.waitForTimeout(300);
    };
    await page.goto(BASE);
    await page.waitForTimeout(600);
    if (device === 'ipad') await check('Open PDF button (white on aqua)', '.top-open');
    await library(true);
    // Light: aqua on cream. Dark: the lighter aqua text on the dark cards (the darker aqua alone gave 3.02:1).
    await check(theme === 'light' ? 'Add More (aqua on cream)' : 'Add More (light aqua on the dark card)', '.add-more');
    await shot('home');
    await library(false);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Guide.pdf', mimeType: 'application/pdf', buffer: pdf() });
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.waitForTimeout(600);
    await check('Ask Pip button (white on aqua)', '.button.ask-pip');
    await shot('reader');
    await page.getByRole('button', { name: /Ask Pip/ }).filter({ visible: true }).first().click({ timeout: 3000 });
    await page.waitForTimeout(400);
    await check('"What Pip\'s AI can do" (aqua on the bubble)', '.pip-chat .ai-help summary');
    await shot('ask-pip');
    await context.close();
  }
} catch (error) { failures.push(`stopped after ${where}: ${String(error.message).split('\n')[0]}`); } finally { await browser.close(); }
console.log(results.join('\n'));
if (failures.length) { console.error(`FAIL ${failures.length}:\n${failures.join('\n')}`); process.exit(1); }
console.log('PASS: white on aqua and aqua on cream are readable in light and dark, iPad and phone');
