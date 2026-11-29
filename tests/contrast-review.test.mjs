import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/base.css', import.meta.url), 'utf8');
function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|[}\\n])${escaped}\\{([^}]*)\\}`));
  assert.ok(match, `Missing ${selector} rule`);
  return match[1];
}
function value(declarations, property) {
  const match = declarations.match(new RegExp(`(?:^|;)${property}:([^;]+)`));
  assert.ok(match, `Missing ${property}`);
  const raw = match[1];
  if (!raw.startsWith('var(')) return raw;
  const name = raw.slice(4, -1);
  return value(rule(':root'), name);
}
function luminance(hex) {
  const digits = hex.slice(1);
  const full = digits.length === 3 ? [...digits].map((v) => v + v).join('') : digits;
  assert.match(full, /^[0-9a-f]{6}$/i);
  const channels = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
test('coral button and library count text meet 4.5:1 contrast, including hover', () => {
  for (const selector of ['.pdf-button', '.count']) {
    const declarations = rule(selector);
    const foreground = value(declarations, 'color');
    const background = value(declarations, 'background');
    assert.ok(contrast(foreground, background) >= 4.5, `${selector} has insufficient contrast`);
    if (selector === '.pdf-button') assert.ok(contrast(foreground, value(rule('.pdf-button:hover'), 'background')) >= 4.5, 'button hover has insufficient contrast');
  }
});
