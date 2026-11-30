// Real-browser check (Chromium via Playwright): the most-used file actions (the owner, 30 Nov 2026: "Add a delete files.
// And save files. Input image, all features that most used"). Pictures (JPG, PNG, WebP) open as documents and HEIC is
// tried (Chromium can't read it: a plain message); the drawing tools' Picture button adds a photo layer without opening
// Layers; Save a copy (library row and the reader's actions) downloads the very bytes that were opened, under their own
// name, for a PDF, a picture and a text file; Share shows only where the device can share files and a cancelled share is
// quiet; Delete asks first, then forgets the file, its drawings on every page, its layers and their photos, also after a
// reload; Delete from the reader goes home; a 390 px phone fits it all.
// Run: npm run build && npx vite preview --port 4178 --host 127.0.0.1 --strictPort & APP_URL=http://127.0.0.1:4178/ node tests/browser/file-actions.mjs
// SHOTS=<folder> also saves screenshots (phone and desktop: the library row's actions, More, the drawing tools).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const SHOTS = process.env.SHOTS;
const DELETE_ASK = (name) => `Delete ${name} from this device? Its drawings, layers and photos go too.`;

function twoPagePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>'];
  for (const c of [5, 6]) objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 500] /Contents ${c} 0 R /Resources << /Font << /F1 7 0 R >> >> >>`);
  for (const s of ['BT /F1 24 Tf 40 250 Td (Page one) Tj ET', 'BT /F1 24 Tf 40 250 Td (Page two) Tj ET']) objects.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const PDF = twoPagePdf();
const NOTES = Buffer.from('# Reading notes\n\nChapter one was the best.\n');
const art = (background) => sharp({ create: { width: 600, height: 400, channels: 3, background } });
const pictures = [
  { name: 'Holiday.jpg', mimeType: 'image/jpeg', buffer: await art('#3366cc').jpeg().toBuffer() },
  { name: 'Scan.png', mimeType: 'image/png', buffer: await art('#e7b83f').png().toBuffer() },
  { name: 'Sticker.webp', mimeType: 'image/webp', buffer: await art('#00a38f').webp().toBuffer() },
];
const photo = await art('#ff0000').png().toBuffer();

const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const local = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), key);
const records = (page, name, store) => page.evaluate(async ([dbName, storeName]) => {
  const db = await new Promise((resolve, reject) => { const r = indexedDB.open(dbName); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  if (!db.objectStoreNames.contains(storeName)) { db.close(); return []; }
  const all = await new Promise((resolve) => { const q = db.transaction(storeName).objectStore(storeName).getAll(); q.onsuccess = () => resolve(q.result); });
  db.close();
  return all.map((r) => (r instanceof Blob ? { blob: r.size } : { id: r.id, name: r.name }));
}, [name, store]);
const library = (page) => records(page, 'pipreader-library', 'documents');
const photos = (page) => records(page, 'pipreader-layer-photos', 'photos');
async function waitFor(check, label) {
  for (let i = 0; i < 60; i += 1) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`Timed out waiting for: ${label}`);
}
async function openFile(page, file) {
  await page.locator('input[type=file]').first().setInputFiles(file);
  await page.locator('.reader-doc', { hasText: file.name }).waitFor();
}
async function draw(page) {
  await page.evaluate(() => document.querySelector('svg.drawing-layer').scrollIntoView({ block: 'center' }));
  const box = await page.locator('svg.drawing-layer').first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.06), box.y + box.height * 0.3);
  await page.mouse.up();
  await page.waitForTimeout(200);
}
async function download(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}
const fitsSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
  const page = await context.newPage();
  const crashes = [];
  page.on('pageerror', (e) => crashes.push(e.message));
  await page.goto(BASE);

  // Pictures open as documents, from the same Open / Upload as a PDF.
  const accept = (await page.locator('input[type=file]').first().getAttribute('accept')).split(',');
  for (const ext of ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.heic']) assert.ok(accept.includes(ext), `Open accepts ${ext}`);
  for (const picture of pictures) {
    await openFile(page, picture);
    await page.locator('.pdf-stage canvas').first().waitFor();
  }
  // HEIC is tried; a browser that can't read it (Chromium) says so plainly instead of "isn't supported".
  await page.locator('input[type=file]').first().setInputFiles({ name: 'IMG_0042.HEIC', mimeType: 'image/heic', buffer: Buffer.from('not a picture Chromium can read') });
  await page.getByRole('alert').filter({ hasText: /IMG_0042\.HEIC.*couldn’t be decoded by this browser/ }).waitFor();
  await page.getByRole('button', { name: 'Dismiss error' }).click();
  console.log('PASS: JPG, PNG and WebP open as documents; HEIC is tried and Chromium says plainly it can’t read it.');

  // The PDF: a picture from the drawing tools' own Picture button (Layers stays closed), and a line on each page.
  await openFile(page, { name: 'Notes.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.locator('svg.drawing-layer').first().waitFor();
  await page.getByRole('button', { name: 'Draw', exact: true }).first().click();
  const pictureButton = page.getByRole('button', { name: 'Add picture' });
  assert.equal(await pictureButton.innerText(), 'Picture', 'the button says Picture');
  assert.equal(await page.getByRole('button', { name: 'Layers', exact: true }).getAttribute('aria-expanded'), 'false', 'no need to open Layers first');
  await shot(page, 'desktop-draw');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), pictureButton.click()]);
  assert.equal(await chooser.element().getAttribute('accept'), 'image/*', 'the picker asks for pictures');
  await chooser.setFiles({ name: 'sunset.png', mimeType: 'image/png', buffer: photo });
  await page.locator('svg.drawing-layer image').waitFor();
  await waitFor(async () => (await photos(page)).length === 1, 'the picture kept on the device');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Draw on sunset' }).getAttribute('aria-pressed'), 'true', 'a photo layer, the one you are on (as from Layers → Photo)');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await draw(page);
  await page.getByRole('button', { name: 'Next page (reader bar)' }).click();
  await page.getByLabel('Page 2', { exact: true }).waitFor();
  await page.locator('svg.drawing-layer').first().waitFor();
  await draw(page);
  const notesKeys = async () => {
    const mine = (all) => Object.keys(all).filter((key) => key.startsWith('Notes.pdf:'));
    return { drawings: mine(await local(page, 'pipreader.drawingsByDocument')), layers: mine(await local(page, 'pipreader.layersByDocument')) };
  };
  await waitFor(async () => (await notesKeys()).drawings.length === 2, 'a line on both pages');
  assert.equal((await notesKeys()).layers.length, 1, 'page 1 has its layers (the picture)');
  console.log('PASS: Picture adds a photo layer straight from the drawing tools; a line on each page.');

  // Save a copy: the bytes that were opened, under their own name, from the library row and from the reader.
  const savedFromRow = await download(page, page.getByRole('button', { name: 'Save a copy of Notes.pdf' }));
  assert.equal(savedFromRow.name, 'Notes.pdf');
  assert.ok(savedFromRow.bytes.equals(PDF), 'the library row saves the same bytes');
  const savedFromReader = await download(page, page.getByRole('button', { name: 'Save a copy', exact: true }));
  assert.equal(savedFromReader.name, 'Notes.pdf');
  assert.ok(savedFromReader.bytes.equals(PDF), 'the reader saves the same bytes');
  const savedPicture = await download(page, page.getByRole('button', { name: 'Save a copy of Holiday.jpg' }));
  assert.equal(savedPicture.name, 'Holiday.jpg');
  assert.ok(savedPicture.bytes.equals(pictures[0].buffer), 'a picture saves as the picture, not the PDF it was shown as');
  await openFile(page, { name: 'notes.md', mimeType: 'text/markdown', buffer: NOTES });
  const savedText = await download(page, page.getByRole('button', { name: 'Save a copy', exact: true }));
  assert.equal(savedText.name, 'notes.md');
  assert.ok(savedText.bytes.equals(NOTES), 'a text document saves as its original file');
  assert.equal(await page.getByRole('button', { name: 'Share file' }).count(), 0, 'no Share where the device can\'t share files');
  console.log('PASS: Save a copy downloads the very file (PDF, picture, text) from the library row and the reader; no Share on this desktop.');

  // Delete from the library row: asks first; Cancel keeps it.
  const asked = [];
  page.once('dialog', (d) => { asked.push(d.message()); void d.dismiss(); });
  await page.getByRole('button', { name: 'Delete Notes.pdf' }).click();
  assert.deepEqual(asked, [DELETE_ASK('Notes.pdf')]);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.file-list .file-open', { hasText: 'Notes.pdf' }).count(), 1, 'Cancel keeps the file');
  assert.equal((await notesKeys()).drawings.length, 2, 'and its drawings');
  await shot(page, 'desktop-library');
  // OK: the file, its stored copy, its drawings on every page, its layers and their photo are gone.
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete Notes.pdf' }).click();
  await waitFor(async () => !(await library(page)).some((r) => r.name === 'Notes.pdf'), 'its stored copy deleted');
  await waitFor(async () => (await photos(page)).length === 0, 'its photo deleted');
  assert.deepEqual(await notesKeys(), { drawings: [], layers: [] }, 'its drawings and layers deleted');
  assert.equal(await page.locator('.file-list .file-open', { hasText: 'Notes.pdf' }).count(), 0);
  assert.equal((await library(page)).length, 4, 'the other files stay');
  await page.reload();
  await page.locator('.file-list .file-open', { hasText: 'Holiday.jpg' }).waitFor();
  assert.equal(await page.locator('.file-list .file-open', { hasText: 'Notes.pdf' }).count(), 0, 'gone after a reload');
  assert.deepEqual(await notesKeys(), { drawings: [], layers: [] }, 'its drawings stay gone after a reload');
  console.log('PASS: Delete asks first (Cancel keeps it), then forgets the file, its drawings, layers and photo, also after a reload.');

  // Delete from the reader (the open file): asks, then goes to the home screen.
  await page.locator('.file-list .file-open', { hasText: 'Scan.png' }).click();
  await page.locator('.reader-doc', { hasText: 'Scan.png' }).waitFor();
  page.once('dialog', (d) => { asked.push(d.message()); void d.accept(); });
  await page.getByRole('button', { name: 'Delete file' }).click();
  await page.getByRole('heading', { name: 'Ask your PDF anything.' }).waitFor();
  assert.equal(asked.at(-1), DELETE_ASK('Scan.png'));
  await waitFor(async () => !(await library(page)).some((r) => r.name === 'Scan.png'), 'Scan.png deleted');
  assert.equal(await page.locator('.file-list .file-open', { hasText: 'Scan.png' }).count(), 0);
  console.log('PASS: Delete from the reader asks, deletes the open file and goes home.');

  // The reader's actions on a Mac, an iPad on its side and a small laptop: all on screen, nothing slides sideways.
  await page.locator('.file-list .file-open', { hasText: 'Holiday.jpg' }).click();
  await page.locator('.reader-doc', { hasText: 'Holiday.jpg' }).waitFor();
  for (const [width, height] of [[1280, 900], [1024, 768], [900, 1000]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const bar = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, buttons: [...document.querySelectorAll('.document-actions button')].filter((b) => b.offsetParent).map((b) => ({ name: b.title || b.innerText.trim(), right: Math.round(b.getBoundingClientRect().right), height: b.getBoundingClientRect().height })) }));
    assert.ok(bar.page <= width, `${width} px: the page never slides sideways (${bar.page} px)`);
    for (const b of bar.buttons) assert.ok(b.right <= width && b.height >= 40, `${width} px: ${b.name} is on screen (${b.right} px)`);
    assert.ok(['Save a copy', 'Delete file'].every((name) => bar.buttons.some((b) => b.name === name)), `${width} px: Save a copy and Delete file are there`);
    await shot(page, `desktop-more-${width}`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await shot(page, 'desktop-dark');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  console.log('PASS: the reader\'s actions fit at 1280, 1024 and 900 px.');
  assert.deepEqual(crashes, [], 'no errors on the page');
  await context.close();

  // Share, where the device can share files (a phone): the file goes to the share sheet; a cancelled share is quiet.
  const sharing = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
  await sharing.addInitScript(() => {
    try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ }
    window.shared = [];
    navigator.canShare = (data) => Boolean(data?.files?.length);
    navigator.share = async (data) => { window.shared.push(data.files.map((f) => `${f.name}:${f.size}`)); if (window.shared.length > 1) throw new DOMException('Share canceled', 'AbortError'); };
  });
  const phone = await sharing.newPage();
  await phone.goto(BASE);
  await openFile(phone, { name: 'Notes.pdf', mimeType: 'application/pdf', buffer: PDF });
  await phone.locator('svg.drawing-layer').first().waitFor();
  const more = phone.getByRole('button', { name: 'More reader actions' });
  await more.click();
  await phone.getByRole('button', { name: 'Share file' }).click();
  await more.click();
  await phone.getByRole('button', { name: 'Share file' }).click(); // cancelled this time
  await phone.waitForTimeout(300);
  assert.deepEqual(await phone.evaluate(() => window.shared), [[`Notes.pdf:${PDF.length}`], [`Notes.pdf:${PDF.length}`]], 'the file itself goes to the share sheet');
  assert.equal(await phone.getByRole('alert').count(), 0, 'a cancelled share is quiet');
  console.log('PASS: Share hands the file to the share sheet where the device can; a cancelled share says nothing.');

  // A 390 px phone: the library row's actions, More and the drawing tools all fit; nothing slides sideways.
  await phone.getByRole('button', { name: 'Library', exact: true }).first().click();
  await phone.getByRole('button', { name: 'Delete Notes.pdf' }).waitFor();
  const row = await phone.evaluate(() => {
    const li = document.querySelector('.file-list > li');
    return { fits: li.scrollWidth <= li.clientWidth + 1, buttons: [...li.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { label: b.getAttribute('aria-label') || b.innerText, right: r.right, height: r.height, width: r.width }; }) };
  });
  assert.ok(row.fits, 'phone: the library row fits the drawer');
  for (const b of row.buttons) {
    assert.ok(b.right <= 390, `phone: ${b.label} is on screen`);
    assert.ok(b.height >= 44 && b.width >= 36, `phone: ${b.label} is big enough to tap (${Math.round(b.width)}x${Math.round(b.height)})`);
  }
  assert.ok(await fitsSideways(phone), 'phone: the library never slides sideways');
  await shot(phone, 'phone-library');
  await phone.getByRole('button', { name: 'Hide library' }).click();
  await more.click();
  for (const name of ['Save a copy', 'Share file', 'Delete file']) assert.ok(await phone.getByRole('button', { name, exact: true }).isVisible(), `phone: More has ${name}`);
  assert.ok(await fitsSideways(phone), 'phone: More never slides sideways');
  await shot(phone, 'phone-more');
  const savedOnPhone = await download(phone, phone.getByRole('button', { name: 'Save a copy', exact: true }));
  assert.ok(savedOnPhone.bytes.equals(PDF), 'phone: Save a copy from More');
  await phone.getByRole('button', { name: 'Draw', exact: true }).last().click();
  const picture = phone.getByRole('button', { name: 'Add picture' });
  const pictureBox = await picture.boundingBox();
  assert.ok(pictureBox && pictureBox.x >= 0 && pictureBox.x + pictureBox.width <= 390 && pictureBox.height >= 44, `phone: Picture is on screen and big enough (${JSON.stringify(pictureBox)})`);
  const pageTop = await phone.evaluate(() => Math.round(document.querySelector('.pdf-stage').getBoundingClientRect().top));
  assert.ok(pageTop < 844 * 0.6, `phone: with Draw open the page still starts high enough to draw on (${pageTop}px)`);
  const colours = await phone.locator('.drawing-colors').boundingBox();
  assert.ok(Math.abs(pictureBox.y - colours.y) < 4, 'phone: Picture sits beside the ink colours, so Draw takes no extra row');
  assert.ok(await fitsSideways(phone), 'phone: the drawing tools never slide sideways');
  await shot(phone, 'phone-draw');
  await phone.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await more.click();
  await shot(phone, 'phone-more-dark');
  phone.once('dialog', (d) => void d.accept());
  await phone.getByRole('button', { name: 'Delete file' }).click();
  await phone.getByRole('heading', { name: 'Ask your PDF anything.' }).waitFor();
  assert.ok(await fitsSideways(phone), 'phone: home after Delete never slides sideways');
  await sharing.close();
  console.log('PASS: on a 390 px phone the library row, More (Save a copy, Share file, Delete file) and Draw (Picture) fit, with 44 px targets.');
} catch (error) {
  console.log(`FAIL: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
