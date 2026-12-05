// The picture shown twice (the owner's iPad screenshot, 1 Dec 2026: a photo layer on a picture zoomed out to 36-46%,
// one copy cut off above the other). styles.css gives every .pdf-stage min-height:380px. A short page (a wide picture,
// or any page zoomed out) then gets a page box taller than its canvas; the drawing layer fills that box, and its SVG
// centres the photo layer lower than the canvas picture: two copies, 28 px apart on an iPad. The page box must be
// exactly the page's size, so the reader resets the old minimum.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the page box is never taller than the page: .app-shell .pdf-stage resets min-height to 0', () => {
  const css = readFileSync(new URL('../src/reader-chrome.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); // comments out
  const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, selector]) => selector.split(',').some((s) => s.trim() === '.app-shell .pdf-stage'));
  assert.ok(rules.some(([, , body]) => /(^|;|\s)min-height:\s*0(px)?\s*(;|$)/.test(body.trim())), '.app-shell .pdf-stage keeps min-height:380px from styles.css, so a short page gets a box taller than its canvas');
});
