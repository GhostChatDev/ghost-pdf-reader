// Real-browser check (Chromium via Playwright): the library survives a reload,
// and removing a document deletes its stored copy.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/library-persistence.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const NAME = 'library-test.pdf';

// A tiny valid two-page PDF, built here so no binary file is needed in the repository.
function twoPagePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 5 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
  ];
  const streams = ['BT /F1 24 Tf 40 150 Td (Page one) Tj ET', 'BT /F1 24 Tf 40 150 Td (Page two) Tj ET'];
  for (const s of streams) objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function storedRecords(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('pipreader-library', 1);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('documents')) { resolve([]); return; }
      const get = db.transaction('documents', 'readonly').objectStore('documents').getAll();
      get.onsuccess = () => resolve(get.result.map((r) => ({ name: r.name, lastPage: r.lastPage, bookmarks: r.bookmarks, size: r.bytes.byteLength })));
      get.onerror = () => resolve([]);
    };
    req.onerror = () => resolve([]);
  }));
}

async function waitFor(check, label) {
  for (let i = 0; i < 50; i += 1) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`Timed out waiting for: ${label}`);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

try {
  // Test 1: open a PDF, go to page 2, bookmark it, reload, find it at page 2 with the bookmark.
  await page.goto(BASE);
  await page.locator('input[type=file]').setInputFiles({ name: NAME, mimeType: 'application/pdf', buffer: twoPagePdf() });
  await page.getByRole('button', { name: 'Next page (reader bar)' }).waitFor();
  await page.getByRole('button', { name: 'Next page (reader bar)' }).click();
  await page.getByLabel('Page 2', { exact: true }).waitFor();
  await page.getByRole('button', { name: '☆ Bookmark' }).click();
  await page.getByRole('button', { name: '★ Bookmarked' }).waitFor();
  await waitFor(async () => { const r = await storedRecords(page); return r.length === 1 && r[0].lastPage === 2 && r[0].bookmarks.includes(2); }, 'bookmark saved in IndexedDB');

  await page.reload();
  const entry = page.locator('.file-list .file-open', { hasText: NAME });
  await entry.waitFor({ timeout: 15000 });
  assert.match(await entry.innerText(), /Last page 2/);
  await entry.click();
  await page.getByLabel('Page 2', { exact: true }).waitFor();
  await page.getByRole('button', { name: '★ Bookmarked' }).waitFor();
  console.log('PASS: the PDF is in the library after reload, at page 2, with its bookmark.');

  // Test 2: delete it (the library's Delete asks first: OK), reload, and it is gone (stored copy deleted too).
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: `Delete ${NAME}` }).click();
  await waitFor(async () => (await storedRecords(page)).length === 0, 'stored copy deleted');
  await page.reload();
  await page.locator('.library-heading').waitFor();
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.file-list .file-open', { hasText: NAME }).count(), 0, 'removed PDF must not come back after reload');
  assert.equal((await storedRecords(page)).length, 0);
  console.log('PASS: the removed PDF is gone after reload and its stored copy is deleted.');

  // Test 3: a stored copy that can't be reopened (like a locked PDF) is listed and can be removed.
  const LOCKED = 'locked-test.pdf';
  await page.evaluate((name) => new Promise((resolve, reject) => {
    const req = indexedDB.open('pipreader-library', 1);
    req.onsuccess = () => {
      const tx = req.result.transaction('documents', 'readwrite');
      tx.objectStore('documents').put({ id: 'locked-1', name, favorite: false, folder: 'General', bookmarks: [], lastPage: 1, order: 0, fileName: name, type: 'application/pdf', bytes: new TextEncoder().encode('not a readable pdf').buffer });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  }), LOCKED);
  await page.reload();
  const removeLocked = page.getByRole('button', { name: `Remove ${LOCKED} from this device` });
  await removeLocked.waitFor({ timeout: 15000 });
  assert.equal((await storedRecords(page)).length, 1, 'a locked copy is kept, not auto-deleted');
  await removeLocked.click();
  await waitFor(async () => (await storedRecords(page)).length === 0, 'locked stored copy deleted');
  await page.reload();
  await page.locator('.library-heading').waitFor();
  await page.waitForTimeout(1500);
  assert.equal(await page.getByRole('button', { name: `Remove ${LOCKED} from this device` }).count(), 0, 'removed locked copy must not come back');
  console.log('PASS: a locked stored copy is listed in the library and Remove deletes it.');

  assert.deepEqual(errors, [], `uncaught page errors: ${errors.join(' | ')}`);
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
