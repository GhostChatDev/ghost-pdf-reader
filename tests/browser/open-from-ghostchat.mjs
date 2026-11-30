// Real-browser check (Chromium via Playwright): Ghost Chat's "Open in PipReader" (the owner, 30 Nov 2026: "make them
// connect make them 1"). A stand-in Ghost Chat page on another local origin holds PipReader in a frame, as
// ghostchat.tech/reader does. PipReader says it's ready; the page hands it a PDF and a picture by message (their bytes);
// each is added to the library and opened; the same PDF handed again opens the copy it has (with its drawing), not a
// second one; a page that isn't the frame's parent is ignored.
// Run: npm run build && npx vite preview --port 4178 --host 127.0.0.1 --strictPort & APP_URL=http://127.0.0.1:4178/ node tests/browser/open-from-ghostchat.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://127.0.0.1:4178/';
const HOST = 'http://localhost:4191'; // the stand-in Ghost Chat page: another origin than PipReader's
const SHOTS = process.env.SHOTS;

function onePagePdf(text) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 500] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const s = `BT /F1 24 Tf 40 250 Td (${text}) Tj ET`;
  objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const PDF = onePagePdf('Lease terms');
const PNG = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#e7b83f' } }).png().toBuffer();

const browser = await chromium.launch();
let server;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  // The stand-in Ghost Chat page (a real local server: Chromium won't put a local site in a page it can't place):
  // PipReader in a frame, and a record of what PipReader says to it.
  const parentPage = `<!doctype html><body style="margin:0"><iframe id="pip" src="${BASE}" style="border:0;width:100vw;height:100vh"></iframe><script>
    window.heard = [];
    addEventListener('message', (e) => { if (e.source === document.getElementById('pip').contentWindow) heard.push(e.data); });
    window.handOver = (b64, name, mime) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
      document.getElementById('pip').contentWindow.postMessage({ type: 'ghostchat:open-file', name, mime, bytes }, '*', [bytes]);
    };
  </script></body>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(parentPage); });
  await new Promise((resolve) => server.listen(Number(new URL(HOST).port), 'localhost', resolve));
  const page = await context.newPage();
  const crashes = [];
  page.on('pageerror', (e) => crashes.push(e.message));
  await page.goto(`${HOST}/reader`);
  const frame = page.frameLocator('#pip');
  const pip = () => page.frames().find((f) => f.url().startsWith(BASE));

  // Ready: PipReader tells the page it's listening (so Ghost Chat knows the frame loaded and can send the file).
  await page.waitForFunction(() => window.heard.some((m) => m?.type === 'pipreader:ready'), null, { timeout: 20000 });

  const hand = (buffer, name, mime) => page.evaluate(([b64, n, m]) => window.handOver(b64, n, m), [buffer.toString('base64'), name, mime]);
  await hand(PDF, 'Lease.pdf', 'application/pdf');
  await frame.locator('.reader-doc', { hasText: 'Lease.pdf' }).waitFor();
  await frame.locator('.pdf-stage canvas').first().waitFor();
  console.log('PASS: a PDF handed over by the Ghost Chat page opens in PipReader.');

  // A line on it, then a picture, then the same PDF again: the copy it has opens, with its line, not a second one.
  await frame.getByRole('button', { name: 'Draw', exact: true }).first().click();
  await frame.getByRole('button', { name: 'Pen', exact: true }).click();
  const box = await frame.locator('svg.drawing-layer').first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.06), box.y + box.height * 0.3);
  await page.mouse.up();
  await frame.locator('svg.drawing-layer path').first().waitFor({ state: 'attached' });

  await hand(PNG, 'Screenshot 2026-11-30.png', 'image/png');
  await frame.locator('.reader-doc', { hasText: 'Screenshot 2026-11-30.png' }).waitFor();
  await frame.locator('.pdf-stage canvas').first().waitFor();
  console.log('PASS: a picture handed over opens as a page.');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/picture-from-ghostchat.png` });

  await hand(PDF, 'Lease.pdf', 'application/pdf');
  await frame.locator('.reader-doc', { hasText: 'Lease.pdf' }).waitFor();
  await frame.locator('svg.drawing-layer path').first().waitFor({ state: 'attached' });
  const names = await pip().evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pipreader-library'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const all = await new Promise((resolve) => { const q = db.transaction('documents').objectStore('documents').getAll(); q.onsuccess = () => resolve(q.result); });
    db.close();
    return all.map((r) => r.name);
  });
  assert.deepEqual(names.filter((n) => n === 'Lease.pdf').length, 1, 'one Lease.pdf in the library');
  assert.ok(names.includes('Screenshot 2026-11-30.png'), 'the picture is kept in the library like a PDF');
  console.log('PASS: the same PDF handed again opens the copy in the library, with its drawing; no second copy.');

  // A message from a window that isn't the frame's parent is ignored.
  await pip().evaluate(() => window.postMessage({ type: 'ghostchat:open-file', name: 'Sneaky.pdf', mime: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4').buffer }, '*'));
  await page.waitForTimeout(800);
  assert.equal(await frame.locator('.file-open', { hasText: 'Sneaky.pdf' }).count(), 0, 'nothing opened');
  console.log('PASS: a file sent by any other window is ignored.');
  assert.deepEqual(crashes, [], 'no page errors');
} finally {
  await browser.close();
  server?.close();
}
