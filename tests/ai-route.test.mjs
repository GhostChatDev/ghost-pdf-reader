import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import { handleAiRequest, limit } from '../server/ai-route.js';

process.env.OPENROUTER_API_KEY = 'test-key-not-real';
process.env.OPENROUTER_MODEL = 'test/model';

async function withServer(run) {
  const server = http.createServer((request, response) => handleAiRequest(request, response));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run(base); } finally { server.close(); }
}

function post(base, body, headers = {}) {
  const realFetch = globalThis.__realFetch || globalThis.fetch;
  return realFetch(`${base}/api/ask-document`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
}

const valid = JSON.stringify({ question: 'What is on page 1?', chunks: [{ page: 1, text: 'Hello' }] });

test('body cap fits eight full 8,000-character chunks of non-ASCII text', () => {
  const chunks = Array.from({ length: 8 }, (_, i) => ({ page: i + 1, text: 'é'.repeat(8000) }));
  const size = Buffer.byteLength(JSON.stringify({ question: 'q', chunks }));
  assert.ok(size < limit, `payload ${size} bytes must fit under ${limit}`);
});

test('oversized body answers 413, not a generic 400', async () => {
  await withServer(async (base) => {
    const response = await post(base, JSON.stringify({ question: 'q', pad: 'x'.repeat(limit + 10) }));
    assert.equal(response.status, 413);
  });
});

test('invalid JSON answers 400', async () => {
  await withServer(async (base) => {
    const response = await post(base, '{not json');
    assert.equal(response.status, 400);
  });
});

test('a request from another website is refused and no wildcard CORS header is sent', async () => {
  await withServer(async (base) => {
    const response = await post(base, valid, { Origin: 'https://evil.example' });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  });
});

test('network failure reaching the AI service answers 502 with a network message', async () => {
  const realFetch = globalThis.fetch;
  globalThis.__realFetch = realFetch;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('https://openrouter.ai')) throw new TypeError('fetch failed');
    return realFetch(url, options);
  };
  try {
    await withServer(async (base) => {
      const response = await post(base, valid, { 'X-Forwarded-For': '10.0.0.9' });
      assert.equal(response.status, 502);
      assert.match((await response.json()).error, /network/i);
    });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('service worker fetches the network before the cache', async () => {
  const source = await fs.readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf("addEventListener('fetch'"));
  assert.ok(handler.indexOf('fetch(request)') < handler.indexOf('caches.match(request)'), 'network must be tried first');
});
