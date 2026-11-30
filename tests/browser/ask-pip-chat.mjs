// Real-browser check (Chromium via Playwright): Ask Pip is a chat, like the owner's mockups (30 Nov 2026): "Your AI
// reading buddy" with the document's name, Pip's welcome (what it can do, how to use it), a composer at the bottom
// ("Ask your PDF anything…", send, and + for the actions), your question and Pip's answer as bubbles, and a
// "Page 2 · Tap to view" chip that opens that page. The chat stays when the panel reopens. On a desktop it's a side
// panel. The AI's answer is a stand-in (Playwright answers /api/ask-document), so nothing is charged.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/ask-pip-chat.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PAGES = ['Welcome to the guide.', 'Applications close on 3 March. Late forms are not accepted.', 'Contact the office for help.'];
function threePagePdf() {
  const n = PAGES.length;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${PAGES.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`];
  PAGES.forEach((text, i) => {
    const s = `BT /F1 18 Tf 60 760 Td (${text}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + n * 2} 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  });
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } })) {
    const context = await browser.newContext({ viewport, hasTouch: name === 'phone' });
    await context.addInitScript(() => { try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ } });
    const page = await context.newPage();
    let asked = 0;
    await page.route('**/api/ask-document', async (route) => {
      asked += 1;
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.question === 'Slow one?') await new Promise((r) => setTimeout(r, 1500));
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ answer: body.question === 'Slow one?' ? 'Here is the slow answer (page 2).' : body.task === 'simple' ? 'In short: send your form before 3 March (page 2).' : 'Applications close on 3 March (page 2).' }) });
    });
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Guide.pdf', mimeType: 'application/pdf', buffer: threePagePdf() });
    await page.locator('.pdf-stage canvas').first().waitFor();
    await page.getByRole('button', { name: 'Ask Pip' }).first().click();
    const chat = page.getByRole('dialog', { name: 'Your AI reading buddy' });
    await chat.waitFor();
    if (!(await chat.getByText('Guide.pdf').count())) failures.push(`${name}: the chat should name the document`);
    if (!(await chat.getByText('What Pip’s AI can do').count())) failures.push(`${name}: Pip's welcome should say what it can do`);
    const box = chat.getByRole('textbox', { name: 'Ask your PDF anything' });
    await box.fill('When do applications close?');
    const send = chat.getByRole('button', { name: 'Send' });
    if (await send.isEnabled()) failures.push(`${name}: sending must wait for the OK to send excerpts`);
    await chat.getByRole('checkbox', { name: /I agree to send document excerpts/ }).check();
    await send.click();
    await chat.getByText('Applications close on 3 March (page 2).').waitFor();
    if (!(await chat.locator('.chat-bubble.from-you').filter({ hasText: 'When do applications close?' }).count())) failures.push(`${name}: your question should show as your bubble`);
    if (!(await chat.locator('.chat-bubble.from-pip').filter({ hasText: '3 March' }).count())) failures.push(`${name}: Pip's answer should show as Pip's bubble`);
    if (await chat.getByRole('button', { name: 'Page 1 · Tap to view' }).count()) failures.push(`${name}: the answer cites page 2 only, so only Page 2 gets a chip`);
    if (name === 'desktop') {
      const r = await chat.boundingBox();
      if (!r || r.width > 480 || Math.round(r.x + r.width) !== viewport.width) failures.push(`desktop: the chat should be a side panel on the right (${JSON.stringify(r)})`);
    }
    await chat.getByRole('button', { name: 'Page 2 · Tap to view' }).first().click();
    await page.waitForTimeout(400);
    if (await chat.count()) failures.push(`${name}: the page chip should close the chat`);
    const badge = (await page.locator('.page-badge').first().textContent())?.trim();
    if (badge !== 'P. 2') failures.push(`${name}: the page chip should open page 2 (${badge})`);
    await page.getByRole('button', { name: 'Ask Pip' }).first().click();
    await chat.waitFor();
    if (!(await chat.locator('.chat-bubble.from-you').filter({ hasText: 'When do applications close?' }).count())) failures.push(`${name}: the chat should still be there when it reopens`);
    await chat.getByRole('button', { name: 'Actions' }).click();
    await chat.getByRole('menuitem', { name: /Explain simply/ }).click();
    await chat.getByText('In short: send your form before 3 March (page 2).').waitFor();
    if (asked !== 2) failures.push(`${name}: expected 2 questions sent, saw ${asked}`);
    // Review, 30 Nov 2026: Enter while a Chinese, Japanese or Korean word is still being typed doesn't send it.
    await box.fill('半分');
    await box.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229, bubbles: true, cancelable: true })));
    await page.waitForTimeout(300);
    if (asked !== 2) failures.push(`${name}: Enter while composing a word sent the question`);
    // Clicking beside the chat while Pip is answering doesn't close it and lose the answer.
    await box.fill('Slow one?');
    await chat.getByRole('button', { name: 'Send' }).click();
    await page.mouse.click(8, Math.round(viewport.height / 2));
    await page.waitForTimeout(300);
    if (!(await chat.count())) failures.push(`${name}: a click beside the chat while Pip answers closed it (the answer was lost)`);
    else { try { await chat.getByText('Here is the slow answer (page 2).').waitFor({ timeout: 5000 }); } catch { failures.push(`${name}: the slow answer never showed`); } }
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('Ask Pip: a chat with bubbles, page chips that open the page, kept when reopened, + for actions, a side panel on desktop');
