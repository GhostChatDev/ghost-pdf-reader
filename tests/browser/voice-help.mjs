// Real-browser check (Chromium via Playwright): when the device has no reading voice, read aloud offers "No sound?
// Turn on a voice", which opens steps for iPhone/iPad, Android, Mac and Windows; when speaking fails the steps open
// at once; with a working voice nothing extra shows and the steps are never downloaded. iPad and phone, light and dark,
// and a phone held sideways (667x320: the steps must not run off the top of the screen, review 3 Dec 2026).
// The browser's voice is replaced by a stand-in, so it runs the same on any machine.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/voice-help.mjs (SHOT=prefix saves pictures)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const PLATFORMS = ['iPhone or iPad', 'Android', 'Mac', 'Windows'];
function onePagePdf() {
  const s = 'BT /F1 20 Tf 60 760 Td (Hello there. This is a page to read aloud.) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${s.length} >>\nstream\n${s}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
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
  for (const [device, viewport] of Object.entries({ ipad: { width: 1024, height: 1366 }, phone: { width: 390, height: 844 }, sideways: { width: 667, height: 320 } })) for (const theme of ['light', 'dark']) for (const voice of ['none', 'fails', 'works']) {
    const name = `${device}-${theme}-${voice}`;
    const context = await browser.newContext({ viewport, hasTouch: true, colorScheme: theme });
    await context.addInitScript((voice) => {
      try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ }
      let timer = 0;
      const voices = voice === 'none' ? [] : [{ name: 'Samantha', lang: 'en-US', localService: true, default: true, voiceURI: 'Samantha' }];
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => voices, addEventListener() {}, removeEventListener() {},
        speak(u) { timer = setTimeout(() => (voice === 'fails' ? u.onerror?.({ error: 'synthesis-failed' }) : u.onend?.()), 400); },
        cancel() { clearTimeout(timer); },
      } });
      window.SpeechSynthesisUtterance = function (text) { this.text = text; };
    }, voice);
    const page = await context.newPage();
    const loaded = [];
    page.on('request', (r) => loaded.push(r.url()));
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'book.pdf', mimeType: 'application/pdf', buffer: onePagePdf() });
    await page.locator('.pdf-stage canvas').first().waitFor();
    if (theme === 'dark') await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await page.waitForTimeout(2200);
    const hint = page.getByRole('button', { name: 'No sound? Turn on a voice' });
    const panel = page.getByRole('region', { name: 'Turn on a reading voice' });
    if (voice === 'none') {
      if (!(await hint.count())) failures.push(`${name}: no "No sound?" button`);
      else { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}-hint.png` }); await hint.click(); }
    }
    if (voice === 'works') {
      if (await hint.count() || await panel.count()) failures.push(`${name}: help shown although the voice works`);
      if (loaded.some((u) => /VoiceHelp/.test(u))) failures.push(`${name}: the steps were downloaded although the voice works`);
    } else {
      if (!(await panel.count())) { failures.push(`${name}: no steps shown`); await context.close(); continue; }
      const text = await panel.textContent();
      for (const p of PLATFORMS) if (!text.includes(p)) failures.push(`${name}: steps miss ${p}`);
      if (/\ba English\b/.test(text)) failures.push(`${name}: the steps say "a English voice"`);
      const fit = await panel.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, w: innerWidth, sw: document.documentElement.scrollWidth }; });
      const close = await page.getByRole('button', { name: 'Close voice help' }).evaluate((el) => el.getBoundingClientRect().top);
      if (close < 0) failures.push(`${name}: the close button is off the top of the screen (${Math.round(close)} px)`);
      if (fit.top < 0 || fit.left < 0 || fit.right > fit.w || fit.sw > fit.w) failures.push(`${name}: the steps don't fit (${JSON.stringify(fit)})`);
      if (voice === 'fails' && !(await page.locator('.read-aloud-now').textContent()).includes('Reading stopped')) failures.push(`${name}: no "Reading stopped"`);
    }
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
    if (voice !== 'works') {
      await page.getByRole('button', { name: 'Close voice help' }).click();
      if (await panel.count()) failures.push(`${name}: the steps didn't close`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('voice help: offered with no voice, opened when speaking fails, hidden and not downloaded with a working voice; iPad and phone, light and dark');
