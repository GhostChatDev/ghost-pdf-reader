import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const route = readFileSync(new URL('../server/ai-route.js', import.meta.url), 'utf8');

test('start screen states the price and that page text and questions are not stored', () => {
  assert.match(app, /Free: no account, no payment\./);
  assert.match(app, /Page text and your questions are not stored/);
});

test('the AI route does not log or write questions or page text', () => {
  assert.doesNotMatch(route, /console\.(log|info)|writeFile|appendFile/);
});
