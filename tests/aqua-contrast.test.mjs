// PipReader's aqua is readable (the owner, 1 Dec 2026: "fix dark mode issues. And light mode issues"). White text on
// aqua buttons and aqua text on PipReader's cream must reach 4.5:1 (WCAG AA). The old aqua #0E8A7D gave 4.24:1 and
// 3.94-4.17:1. Each colour is read from PipReader's own CSS, so a change there is caught here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const WHITE = '#FFFFFF';

// The body of the first rule whose selector list is exactly `selector` (whitespace ignored).
function rule(css, selector) {
  const want = selector.replace(/\s+/g, ' ').trim();
  const re = /([^{}]+)\{([^{}]*)\}/g; let m;
  while ((m = re.exec(css))) if (m[1].split(';').pop().replace(/\s+/g, ' ').trim() === want) return m[2];
  assert.fail(`Missing ${selector} rule`);
}
function hex(body, property) {
  const m = body.match(new RegExp(`(?:^|[;{\\s])${property.replace(/-/g, '\\-')}\\s*:\\s*(#[0-9a-f]{6})`, 'i'));
  assert.ok(m, `Missing ${property}`);
  return m[1];
}
function luminance(colour) {
  const c = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function readable(fg, bg, what) {
  const r = ratio(fg, bg);
  assert.ok(r >= 4.5, `${what}: ${fg} on ${bg} is ${r.toFixed(2)}:1, needs 4.5:1`);
}

const base = read('base.css');
const theme = read('theme.css');
const chat = read('components/pip-chat.css');
const root = rule(base, ':root');
const aqua = hex(root, '--aqua');

test('white text on aqua buttons is readable, in light and in dark mode', () => {
  readable(WHITE, aqua, 'light-mode aqua buttons (Open, Ask Pip, page badge)');
  readable(WHITE, hex(rule(theme, 'html[data-theme="dark"]'), '--aqua'), 'dark-mode aqua buttons');
  readable(WHITE, hex(rule(read('styles.css'), '.citation-chip'), 'background'), 'Ask Pip page chips');
});

test('aqua text on cream is readable', () => {
  readable(aqua, hex(root, '--surface'), 'aqua text on the cream cards');
  const bubble = hex(rule(chat, '.chat-bubble'), 'background');
  readable(hex(rule(chat, '.pip-chat .ai-help summary, .chat-sources summary'), 'color'), bubble, '"What Pip\'s AI can do" and "Check the source"');
  readable(hex(rule(chat, '.pip-chat .ai-billing'), 'color'), bubble, 'Ask Pip\'s "Free answer" line');
});

test('in dark mode, Ask Pip\'s "Free answer" line gets a light aqua', () => {
  const darkBubble = hex(rule(chat, 'html[data-theme="dark"] .chat-bubble'), 'background');
  const body = rule(chat, 'html[data-theme="dark"] .pip-chat .ai-help summary, html[data-theme="dark"] .chat-sources summary, html[data-theme="dark"] .pip-chat .ai-billing');
  readable(hex(body, 'color'), darkBubble, 'dark-mode "Free answer" line');
});

// Review of #77: the darker aqua also colours text on dark surfaces in dark mode ("Add More", the welcome eyebrow,
// the pen badge, the upload card's title, the chosen settings tone): 3.48:1 fell to 3.02:1 on the dark cards. Those
// texts take a light aqua there, the same rule and colour as PR #76.
test('in dark mode, aqua text on the dark surfaces is a light aqua', () => {
  const dark = rule(theme, 'html[data-theme="dark"]');
  const body = rule(theme, 'html[data-theme="dark"] :is(.add-more,.pen-badge,.intro-pen,.eyebrow,.welcome-eyebrow,.upload-card strong,.settings-tone[aria-checked="true"])');
  const name = body.match(/color\s*:\s*var\((--[\w-]+)\)/);
  assert.ok(name, 'dark-mode aqua text needs its own colour');
  const colour = hex(dark, name[1]);
  readable(colour, hex(dark, '--surface'), 'dark-mode aqua text on the dark cards');
  readable(colour, hex(dark, '--surface-raised'), 'dark-mode aqua text on the library');
  readable(colour, hex(dark, '--bg'), 'dark-mode aqua text on the page');
});
