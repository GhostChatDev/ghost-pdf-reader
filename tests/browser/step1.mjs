// Browser tests for step 1: Markdown renders as formatted text; Add More opens the file picker.
// Usage: node tests/browser/step1.mjs <base-url>
import { chromium } from 'playwright-core';

const base = process.argv[2] || 'http://localhost:4173/';
const md = '# Hello Pip\n\nSome **bold** text and a [link](https://example.com).\n\n- first item\n- second item\n\nUse `code` here.\n';
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); console.log(`${ok ? 'PASS' : 'FAIL'}: ${message}`); };

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  await page.getByRole('button', { name: 'Get Started' }).click();
  await page.locator('[data-testid="file-input"]').setInputFiles({ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from(md) });

  // Test 1: a real heading, not "# Hello Pip"
  await page.locator('[data-testid="markdown-view"], .text-reader').first().waitFor({ timeout: 10000 }).catch(() => {});
  const view = '[data-testid="markdown-view"]';
  check((await page.locator(`${view} h1`).count()) === 1, 'markdown shows a real <h1> heading');
  check((await page.locator(`${view} h1`).first().innerText().catch(() => '')) === 'Hello Pip', 'heading text is "Hello Pip" without the # mark');
  check((await page.locator(`${view} strong`).count()) === 1, 'bold text is a <strong>');
  check((await page.locator(`${view} li`).count()) === 2, 'list has 2 items');
  check((await page.locator(`${view} a[href="https://example.com"]`).count()) === 1, 'link is a real link');
  check((await page.locator(`${view} code`).count()) === 1, 'inline code is a <code>');
  check(!(await page.locator('body').innerText()).includes('# Hello Pip'), 'raw "# Hello Pip" is not on the page');

  // Test 2: Add More opens the file picker on desktop
  const addMore = page.locator('[data-testid="add-more"]');
  await addMore.scrollIntoViewIfNeeded().catch(() => {});
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null),
    addMore.click().catch(() => {}),
  ]);
  check(Boolean(chooser), 'Add More opens the file picker at 1280px');
  const leftOver = await page.locator('[data-testid="file-input"]').evaluate((el) => el.value);
  check(leftOver === '', `Add More clears the previous selection so the same file can be picked again (value was "${leftOver}")`);
  check(errors.length === 0, `no uncaught page errors ${errors.join('|')}`);
} finally {
  await browser.close();
}
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log('\nAll step 1 browser checks passed');
