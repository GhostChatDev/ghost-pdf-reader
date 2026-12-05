// Real-browser check (Chromium via Playwright): a device that has voices, but none in the document's language (only
// English voices, a Japanese book), reads it in silence. Read aloud offers the steps then too, naming the language; an
// English document on the same device shows nothing extra. iPad and phone. The browser's voice is a stand-in.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/voice-help-language.mjs (SHOT=prefix saves pictures)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const BOOKS = {
  japanese: '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。',
  english: 'This is the first sentence of the book. It is in English, and the device has an English voice, so it reads out loud.',
};

const browser = await chromium.launch();
const failures = [];
try {
  for (const [device, viewport] of Object.entries({ ipad: { width: 1024, height: 1366 }, phone: { width: 390, height: 844 } })) for (const [book, text] of Object.entries(BOOKS)) {
    const name = `${device}-${book}`;
    const context = await browser.newContext({ viewport, hasTouch: true });
    await context.addInitScript(() => {
      try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ }
      let timer = 0;
      const voices = [{ name: 'Samantha', lang: 'en-US', localService: true, default: true, voiceURI: 'Samantha' }];
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => voices, addEventListener() {}, removeEventListener() {},
        speak(u) { timer = setTimeout(() => u.onend?.(), 400); },
        cancel() { clearTimeout(timer); },
      } });
      window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    });
    const page = await context.newPage();
    await page.goto(BASE);
    await page.locator('input[type=file]').first().setInputFiles({ name: `${book}.txt`, mimeType: 'text/plain', buffer: Buffer.from(text) });
    await page.getByRole('button', { name: 'Read aloud' }).first().click();
    await page.waitForTimeout(2200);
    const hint = page.getByRole('button', { name: 'No sound? Turn on a voice' });
    if (book === 'english') {
      if (await hint.count()) failures.push(`${name}: help offered although there is an English voice`);
    } else if (!(await hint.count())) failures.push(`${name}: no "No sound?" button although no voice can read Japanese`);
    else {
      await hint.click();
      const panel = page.getByRole('region', { name: 'Turn on a reading voice' });
      if (!(await panel.textContent()).includes('Japanese')) failures.push(`${name}: the steps don't say which language to add`);
    }
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('voice help: offered when no voice speaks the document\'s language, and says which language; not offered for English');
