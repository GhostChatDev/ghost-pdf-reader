// Real-browser check (Chromium via Playwright): more lofi moods (the owner, 30 Nov 2026: "Add more lofi music that boost
// creativity mood... and dopamine"). The music picker lists Sunny, Create, Glow and Lift beside the calm three, each with
// a one-line description; picking one while the music plays switches to it at once in the same player (one audio
// context, one scheduler) and it's remembered after a reload. The picker fits a phone, an iPad and a desktop, light and
// dark. The test can't hear anything: it watches the Web Audio notes being made.
// Run: npm run build && npx vite preview --port 4173 & node tests/browser/lofi-moods.mjs (SHOT=/path/prefix for pictures)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.APP_URL || 'http://localhost:4173/';
const MOODS = [
  ['Calm study', 'calm'], ['Rainy window', 'rain'], ['Late night', 'night'],
  ['Sunny', 'sunny'], ['Create', 'create'], ['Glow', 'glow'], ['Lift', 'lift'],
];
const hz = (note) => 440 * 2 ** ((note - 69) / 12);
// Each new mood's first chord has a note no other mood's first chord has; hearing it means that mood is playing.
const SIGNATURE = { sunny: [62, 66, 71], lift: [60, 65, 69] };

const browser = await chromium.launch();
const failures = [];
try {
  const sizes = { phone: { width: 390, height: 844 }, ipad: { width: 820, height: 1180 }, desktop: { width: 1280, height: 800 } };
  for (const [name, viewport] of Object.entries(sizes)) {
    const context = await browser.newContext({ viewport, hasTouch: name !== 'desktop' });
    await context.addInitScript(() => {
      try { localStorage.setItem('pipreader.introSeen', '1'); } catch { /* ignore */ }
      // Watch the audio the page makes: every context, every oscillator, and the player's 50 ms scheduler.
      const Real = window.AudioContext;
      window.__ctx = [];
      window.__osc = [];
      window.AudioContext = class extends Real { constructor(...a) { super(...a); window.__ctx.push(this); } };
      const make = Real.prototype.createOscillator;
      Real.prototype.createOscillator = function () { const o = make.call(this); window.__osc.push(o); return o; };
      const every = window.setInterval.bind(window);
      const clear = window.clearInterval.bind(window);
      window.__timers = new Set();
      window.setInterval = (fn, ms, ...rest) => { const id = every(fn, ms, ...rest); if (ms === 50) window.__timers.add(id); return id; };
      window.clearInterval = (id) => { window.__timers.delete(id); return clear(id); };
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(BASE);
    const openPicker = async () => {
      if (name === 'phone') await page.locator('.topbar').getByRole('button', { name: 'Library' }).click();
      await page.getByRole('button', { name: /focus music/i }).first().click();
      await page.locator('.lofi-panel').waitFor();
    };
    await openPicker();
    const group = page.getByRole('radiogroup', { name: 'Mood' });
    const listed = await group.getByRole('radio').evaluateAll((els) => els.map((e) => e.labels?.[0]?.querySelector('strong')?.textContent?.trim() ?? ''));
    try { assert.deepEqual(listed, MOODS.map(([label]) => label)); } catch { failures.push(`${name}: the picker lists ${JSON.stringify(listed)}`); }
    for (const [label] of MOODS.slice(3)) {
      const description = await group.locator('label', { has: page.getByRole('radio', { name: new RegExp(`^${label}`) }) }).locator('small').textContent().catch(() => '');
      if (!description || description.length < 10) failures.push(`${name}: ${label} has no description`);
    }

    // Pick Sunny, press Play: the audio context runs and Sunny's first chord is made.
    await page.getByRole('radio', { name: /^Sunny/ }).check();
    await page.getByRole('button', { name: 'Play music' }).click();
    await page.waitForTimeout(700);
    const notesOf = (mood) => page.evaluate((freqs) => freqs.every((f) => window.__osc.some((o) => Math.abs(o.frequency.value - f) < 0.05)), SIGNATURE[mood].map(hz));
    const audio = () => page.evaluate(() => ({ contexts: window.__ctx.length, state: window.__ctx[0]?.state, notes: window.__osc.length, timers: window.__timers.size }));
    let a = await audio();
    if (a.contexts !== 1 || a.state !== 'running' || a.notes < 4) failures.push(`${name}: Sunny didn't start playing ${JSON.stringify(a)}`);
    if (!(await notesOf('sunny'))) failures.push(`${name}: Sunny's chord wasn't played`);

    // Switch to Lift while playing: still one context and one scheduler, and Lift's chord comes straight away.
    await page.getByRole('radio', { name: /^Lift/ }).check();
    await page.waitForTimeout(700);
    a = await audio();
    if (a.contexts !== 1 || a.timers !== 1 || a.state !== 'running') failures.push(`${name}: switching stacked players or stopped ${JSON.stringify(a)}`);
    if (!(await notesOf('lift'))) failures.push(`${name}: Lift's chord wasn't played after switching`);
    for (const mood of ['create', 'glow', 'calm', 'lift']) await page.locator(`input[type=radio][value=${mood}]`).check();
    await page.waitForTimeout(400);
    a = await audio();
    if (a.contexts !== 1 || a.timers !== 1) failures.push(`${name}: quick switching stacked players ${JSON.stringify(a)}`);

    // It fits: the whole panel on screen, no sideways scroll, every mood a full-size touch target.
    const fit = await page.evaluate(() => {
      const p = document.querySelector('.lofi-panel').getBoundingClientRect();
      const rows = [...document.querySelectorAll('.lofi-mood')].map((r) => r.getBoundingClientRect());
      const inner = document.querySelector('.lofi-panel');
      return { left: p.left, right: p.right, top: p.top, bottom: p.bottom, w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth,
        shortest: Math.min(...rows.map((r) => r.height)), clipped: inner.scrollWidth > inner.clientWidth };
    });
    if (fit.left < 0 || fit.right > fit.w || fit.top < 0 || fit.bottom > fit.h || fit.sw > fit.w || fit.clipped) failures.push(`${name}: the picker doesn't fit ${JSON.stringify(fit)}`);
    if (!(fit.shortest >= 44)) failures.push(`${name}: a mood is smaller than a 44 px touch target (${fit.shortest})`);
    if (process.env.SHOT) await page.locator('.lofi-panel').screenshot({ path: `${process.env.SHOT}-${name}-light.png` });
    await page.getByRole('button', { name: 'Pause music' }).click();

    // After a reload the picked mood is still picked, and nothing plays until Play is pressed.
    await page.reload();
    await openPicker();
    if (!(await page.getByRole('radio', { name: /^Lift/ }).isChecked())) failures.push(`${name}: Lift wasn't remembered after a reload`);
    if ((await page.evaluate(() => window.__ctx.length)) !== 0) failures.push(`${name}: music started by itself after a reload`);

    // Dark mode: the panel and the picked mood still read clearly.
    await page.getByRole('button', { name: 'Close music controls' }).click();
    if (name === 'phone') await page.locator('.scrim').click().catch(() => {});
    const dark = page.getByRole('button', { name: 'Switch to dark mode' });
    if (name === 'phone' && !(await dark.isVisible())) await page.locator('.topbar').getByRole('button', { name: 'Library' }).click();
    await dark.click();
    if (name === 'phone' && (await page.locator('.lofi-panel').count()) === 0 && !(await page.getByRole('button', { name: /focus music/i }).first().isVisible())) await page.locator('.topbar').getByRole('button', { name: 'Library' }).click();
    await page.getByRole('button', { name: /focus music/i }).first().click();
    await page.locator('.lofi-panel').waitFor();
    const colours = await page.evaluate(() => {
      const picked = document.querySelector('.lofi-mood:has(input:checked)');
      const s = getComputedStyle(picked);
      return { bg: getComputedStyle(document.querySelector('.lofi-panel')).backgroundColor, text: s.color, border: s.borderColor };
    });
    if (colours.bg === 'rgb(255, 255, 255)' || colours.text === colours.bg) failures.push(`${name}: dark mode colours look wrong ${JSON.stringify(colours)}`);
    if (process.env.SHOT) await page.locator('.lofi-panel').screenshot({ path: `${process.env.SHOT}-${name}-dark.png` });
    if (process.env.SHOT && name !== 'ipad') await page.screenshot({ path: `${process.env.SHOT}-${name}-dark-page.png` });
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('lofi moods: seven moods listed with descriptions, picking one plays it in one player, remembered after reload, fits phone, iPad and desktop in light and dark');
