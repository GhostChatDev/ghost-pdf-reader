// Browser tests for step 1: Markdown renders as formatted text; Add More opens the picker on desktop.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const url = process.env.APP_URL || 'http://localhost:4173/';
const browser = await chromium.launch();
let failed = 0;
async function run(name, fn) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  try { await fn(page); console.log('PASS:', name); }
  catch (error) { failed += 1; console.log('FAIL:', name, '-', error.message); }
  finally { await page.close(); }
}
async function start(page) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Get Started' }).click();
}
const md = '# Real Heading\n\nSome **bold** text and a [link](https://example.com).\n\n- first item\n- second item\n\n`code here`\n';

await run('a .md file shows a real heading, not "# Heading"', async (page) => {
  await start(page);
  await page.getByTestId('file-input').setInputFiles({ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from(md) });
  await page.getByRole('heading', { name: 'Real Heading', level: 1 }).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('.markdown-body strong').innerText(), 'bold');
  assert.equal(await page.locator('.markdown-body li').count(), 2);
  assert.equal(await page.locator('.markdown-body a').getAttribute('href'), 'https://example.com');
  assert.equal(await page.locator('.markdown-body code').innerText(), 'code here');
  assert.ok(!(await page.locator('.markdown-body').innerText()).includes('# Real'));
});

await run('Add More opens the file picker on desktop, even with many files open', async (page) => {
  await start(page);
  const files = Array.from({ length: 10 }, (_, i) => ({ name: `f${i}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`# File ${i}`) }));
  await page.getByTestId('file-input').setInputFiles(files);
  await page.getByRole('heading', { name: 'File 0' }).waitFor({ timeout: 5000 });
  const button = page.getByRole('button', { name: /Add More/ });
  const box = await button.boundingBox();
  assert.ok(box && box.y + box.height <= 720, `Add More must be on screen, but sits at y=${box && box.y}`);
  const chooser = page.waitForEvent('filechooser', { timeout: 4000 });
  await button.click();
  await chooser;
});

await browser.close();
if (failed) { console.log(`FAIL: ${failed} browser test(s) failed`); process.exit(1); }
