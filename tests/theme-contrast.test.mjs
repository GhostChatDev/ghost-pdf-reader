// Dark and light mode contrast (the owner, 1 Dec 2026: "fix dark mode issues. And light mode issues"). Each pair below
// is a colour on what it sits on, read from PipReader's own CSS: text needs 4.5:1, icons and outlines 3:1 (WCAG AA).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^\n]*\n/g, '');
// In the order the app loads them, so a later rule wins, as in the browser.
const FILES = ['base.css', 'styles.css', 'pip-design.css', 'reader-tools.css', 'theme.css', 'reader-chrome.css', 'settings.css', 'components/pip-chat.css'];
const css = FILES.map(read).join('\n');
const DARK = 'html[data-theme="dark"]';

// Splits a selector list at top-level commas and opens one `:is(a,b)` group, so `X :is(.a,.b)` matches `X .a`.
function selectors(list) {
  const parts = []; let depth = 0; let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === '(') depth += 1; else if (list[i] === ')') depth -= 1;
    else if (list[i] === ',' && depth === 0) { parts.push(list.slice(start, i)); start = i + 1; }
  }
  parts.push(list.slice(start));
  return parts.map((s) => s.replace(/\s+/g, ' ').trim()).flatMap((s) => {
    const m = s.match(/^(.*?):is\(([^()]*)\)(.*)$/);
    return m ? selectors(m[2]).map((inner) => `${m[1]}${inner}${m[3]}`) : [s];
  });
}
function rules() {
  const out = []; const re = /([^{}@]+)\{([^{}]*)\}/g; let m;
  while ((m = re.exec(css))) out.push({ selectors: selectors(m[1]), body: m[2] });
  return out;
}
const RULES = rules();
// The last value a rule with exactly this selector gives the property (the cascade, without specificity).
function declared(selector, property) {
  let found;
  for (const rule of RULES) {
    if (!rule.selectors.includes(selector)) continue;
    const m = rule.body.match(new RegExp(`(?:^|;)\\s*${property.replace(/[-]/g, '\\-')}\\s*:([^;]+)`));
    if (m) found = m[1].trim().replace(/\s*!important$/, '');
  }
  return found;
}
function token(name, theme) {
  const value = (theme === 'dark' && declared(DARK, name)) || declared(':root', name);
  assert.ok(value, `Missing ${name}`);
  return value;
}
// A colour from a declaration: a hex, a var(), or the colour in a shorthand such as `1px solid var(--muted)`.
function colour(value, theme) {
  assert.ok(value, 'Missing declaration');
  const v = value.match(/var\((--[\w-]+)\)/);
  if (v) return colour(token(v[1], theme), theme);
  const hex = value.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/i);
  assert.ok(hex, `No colour in "${value}"`);
  return hex[0].length === 4 ? `#${[...hex[0].slice(1)].map((c) => c + c).join('')}` : hex[0];
}
function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function pair(name, fg, bg, min) {
  const r = ratio(fg, bg);
  assert.ok(r >= min, `${name}: ${fg} on ${bg} is ${r.toFixed(2)}:1, needs ${min}:1`);
}
const darkSurface = colour('var(--surface)', 'dark');

test('dark: brush previews show on their card (H1) and the default ink still shows on them', () => {
  const ink = readFileSync(new URL('../src/components/DrawingTools.tsx', import.meta.url), 'utf8').match(/\{\['(#[0-9a-f]{6})'/i)[1];
  pair('Brush preview card, dark', ink, colour(declared(`${DARK} .brush-sample`, 'background'), 'dark'), 3);
});

test('both: the custom-colour square has an outline you can see (H2)', () => {
  const border = declared('.custom-color input', 'border');
  pair('Custom colour outline, light', colour(border, 'light'), colour(declared('.drawing-toolbar', 'background'), 'light'), 3);
  // Dark mode gives every input a dark border (theme.css), so the square needs its own dark rule.
  pair('Custom colour outline, dark', colour(declared(`${DARK} .custom-color input`, 'border-color'), 'dark'), darkSurface, 3);
});

test('dark: aqua text is a lighter aqua (H3)', () => {
  for (const sel of ['.add-more', '.pen-badge', '.intro-pen', '.eyebrow', '.upload-card strong', '.settings-tone[aria-checked="true"]']) {
    pair(`${sel}, dark`, colour(declared(`${DARK} ${sel}`, 'color'), 'dark'), darkSurface, 4.5);
  }
});

test('dark: Lofi chosen mood line (H4) and volume track (H5)', () => {
  pair('Chosen mood line, dark', colour(declared(`${DARK} .lofi-mood.is-picked small`, 'color'), 'dark'), colour('var(--aqua-light)', 'dark'), 4.5);
  const track = colour(declared(`${DARK} .lofi-panel input[type=range]::-webkit-slider-runnable-track`, 'background'), 'dark');
  assert.notEqual(track.toLowerCase(), '#ffffff', 'Volume track is still white');
  pair('Volume track, dark', track, darkSurface, 3);
  pair('Volume knob on its track, dark', colour(declared(`${DARK} .lofi-panel input[type=range]::-webkit-slider-thumb`, 'background'), 'dark'), track, 3);
});

test('both: a hovered or open tool keeps its name readable (H6)', () => {
  for (const sel of ['.drawing-tools .icon-button:hover .tool-name', '.brushes-toggle[aria-expanded="true"] .tool-name']) {
    for (const theme of ['light', 'dark']) pair(`${sel}, ${theme}`, colour(declared(sel, 'color'), theme), colour('var(--aqua-light)', theme), 4.5);
  }
});

test('light: Ask Pip\'s file name (H9), active tool icon (H10), PDF badge (H11)', () => {
  pair('Ask Pip file name, light', colour(declared('.pip-chat-doc span', 'color'), 'light'), colour(declared('.pip-chat', 'background'), 'light'), 4.5);
  pair('Ask Pip file name, dark', colour(declared(`${DARK} .pip-chat-doc span`, 'color') || declared('.pip-chat-doc span', 'color'), 'dark'), colour(declared(`${DARK} .pip-chat`, 'background'), 'dark'), 4.5);
  for (const sel of ['.drawing-tools .active', '.brushes-toggle.active']) {
    for (const theme of ['light', 'dark']) pair(`${sel} icon, ${theme}`, colour(declared(sel, 'color'), theme), colour(declared(sel, 'background'), theme), 3);
  }
  pair('File badge', colour(declared('.file-badge', 'color'), 'light'), colour(declared('.file-badge', 'background'), 'light'), 4.5);
});
