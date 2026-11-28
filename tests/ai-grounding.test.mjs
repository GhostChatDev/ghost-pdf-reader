import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { handleAiRequest } from '../server/ai-route.js';

const realFetch = globalThis.fetch;

async function withServer(run) {
  const server = http.createServer((request, response) => handleAiRequest(request, response));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run(base); } finally { server.close(); }
}

function post(base, value, ip) {
  return realFetch(`${base}/api/ask-document`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(value) });
}

function configure() {
  process.env.OPENROUTER_API_KEY = 'test-key-not-real';
  process.env.OPENROUTER_MODEL = 'test/model';
}

test('missing server configuration answers 503 with the variables to set', async () => {
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_MODEL;
  await withServer(async (base) => {
    const response = await post(base, { question: 'q', chunks: [{ page: 1, text: 'a' }] }, '10.1.0.1');
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /OPENROUTER_API_KEY/);
  });
});

test('more than eight excerpts are refused before anything is sent upstream', async () => {
  configure();
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('should not be called'); };
  try {
    await withServer(async (base) => {
      const chunks = Array.from({ length: 9 }, (_, i) => ({ page: i + 1, text: 'x' }));
      const response = await post(base, { question: 'q', chunks }, '10.1.0.2');
      assert.equal(response.status, 400);
      assert.equal(called, false);
    });
  } finally { globalThis.fetch = realFetch; }
});

test('excerpts reach the model labelled with their page numbers, with the configured model and grounding rule', async () => {
  configure();
  let sent;
  globalThis.fetch = async (url, options) => {
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify({ model: 'test/model', choices: [{ message: { content: 'It is on page 3.' }, finish_reason: 'stop' }], usage: { cost: 0.0012 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await withServer(async (base) => {
      const response = await post(base, { question: 'Where is the budget?', chunks: [{ page: 1, text: 'Intro' }, { page: 3, text: 'Budget 42' }] }, '10.1.0.3');
      const data = await response.json();
      assert.equal(response.status, 200);
      assert.equal(data.answer, 'It is on page 3.');
      assert.equal(data.cost, 0.0012);
    });
  } finally { globalThis.fetch = realFetch; }
  assert.equal(sent.model, 'test/model');
  assert.match(sent.messages[0].content, /only from the supplied excerpts/i);
  assert.match(sent.messages[1].content, /\[Excerpt 1, page 1\]\nIntro/);
  assert.match(sent.messages[1].content, /\[Excerpt 2, page 3\]\nBudget 42/);
});

test('when the reader cancels, the server aborts its request to the AI service', async () => {
  configure();
  let upstreamAborted = false;
  let started;
  const upstreamStarted = new Promise((resolve) => { started = resolve; });
  globalThis.fetch = (url, options) => new Promise((resolve, reject) => {
    started();
    options.signal.addEventListener('abort', () => { upstreamAborted = true; reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
  });
  try {
    await withServer(async (base) => {
      const { port } = new URL(base);
      const request = http.request({ host: '127.0.0.1', port, path: '/api/ask-document', method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.1.0.4' } });
      request.on('error', () => {});
      request.end(JSON.stringify({ question: 'q', chunks: [{ page: 1, text: 'a' }] }));
      await upstreamStarted;
      request.destroy();
      for (let i = 0; i < 50 && !upstreamAborted; i += 1) await new Promise((r) => setTimeout(r, 20));
    });
  } finally { globalThis.fetch = realFetch; }
  assert.equal(upstreamAborted, true);
});
