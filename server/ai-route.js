import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 8 chunks x 8,000 characters, up to 3 UTF-8 bytes each, plus JSON escaping.
export const limit = 320 * 1024;
const rateWindow = 60_000;
const requests = new Map();

class TooLargeError extends Error {}

// Same-origin only: no Access-Control-Allow-Origin header, so other websites cannot read answers.
function send(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readBody(request) {
  let size = 0;
  const parts = [];
  for await (const part of request) {
    size += part.length;
    if (size > limit) throw new TooLargeError('Request too large');
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

// A browser sends Origin on cross-site POSTs; refuse any origin that is not this server.
export function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.host; } catch { return false; }
}

function clientKey(request) {
  const forwarded = process.env.TRUST_PROXY === '1' ? String(request.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
  return forwarded || request.socket.remoteAddress || 'unknown';
}

function allowed(request) {
  const key = clientKey(request);
  const now = Date.now();
  const previous = (requests.get(key) || []).filter((time) => now - time < rateWindow);
  if (previous.length >= 10) return false;
  previous.push(now);
  requests.set(key, previous);
  return true;
}

export async function handleAiRequest(request, response) {
  if (request.method !== 'POST') return send(response, 405, { error: 'Use POST from this app.' });
  if (!sameOrigin(request)) return send(response, 403, { error: 'Requests from other websites are not allowed.' });
  if (!process.env.OPENROUTER_API_KEY || !process.env.OPENROUTER_MODEL) {
    return send(response, 503, { error: 'AI is not configured on this server. Set OPENROUTER_API_KEY and OPENROUTER_MODEL.' });
  }
  if (!allowed(request)) return send(response, 429, { error: 'Too many requests. Try again in a minute.' });
  try {
    const body = await readBody(request);
    if (typeof body.question !== 'string' || !body.question.trim() || body.question.length > 4000) return send(response, 400, { error: 'A question of up to 4,000 characters is required.' });
    if (!Array.isArray(body.chunks) || body.chunks.length < 1 || body.chunks.length > 8 || body.chunks.some((chunk) => typeof chunk.text !== 'string' || typeof chunk.page !== 'number' || chunk.text.length > 8000)) return send(response, 400, { error: 'Provide one to eight text chunks with page numbers.' });
    const controller = new AbortController();
    response.on('close', () => {
      if (!response.writableEnded) controller.abort();
    });
    const source = body.chunks.map((chunk, index) => `[Excerpt ${index + 1}, page ${Math.max(1, Math.floor(chunk.page))}]\n${chunk.text}`).join('\n\n');
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json', 'X-OpenRouter-Title': 'Ghost Reader' },
      signal: controller.signal,
      body: JSON.stringify({ model: process.env.OPENROUTER_MODEL, max_tokens: 1600, usage: { include: true }, messages: [
        { role: 'system', content: 'Answer only from the supplied excerpts. Cite page numbers. Say plainly when they do not contain the answer.' },
        { role: 'user', content: `${source}\n\nQuestion: ${body.question}` },
      ] }),
    });
    const data = await upstream.json();
    if (!upstream.ok) return send(response, upstream.status === 429 ? 429 : 502, { error: upstream.status === 429 ? 'The AI service is busy or its limit was reached.' : 'The AI service could not answer this request.' });
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return send(response, 502, { error: 'The AI service returned no answer.' });
    return send(response, 200, { answer: content, model: data.model, usage: data.usage || null, cost: typeof data.usage?.cost === 'number' ? data.usage.cost : null, truncated: data.choices[0].finish_reason === 'length' });
  } catch (error) {
    if (error instanceof TooLargeError) return send(response, 413, { error: 'The excerpts are too large. Ask about a shorter selection.' });
    if (error instanceof SyntaxError) return send(response, 400, { error: 'The request was not valid JSON.' });
    if (error?.name === 'AbortError') { if (!response.writableEnded) response.destroy(); return; }
    return send(response, 502, { error: 'The server could not reach the AI service. Check the network and try again.' });
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  if (url.pathname === '/api/ask-document') return handleAiRequest(request, response);
  if (request.method === 'OPTIONS') return handleAiRequest(request, response);
  if (!['GET', 'HEAD'].includes(request.method || '')) return send(response, 404, { error: 'Not found' });
  try {
    const pathname = decodeURIComponent(url.pathname);
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const root = path.resolve(process.cwd(), 'dist');
    const file = path.resolve(root, relative);
    if (!file.startsWith(`${root}${path.sep}`)) return send(response, 403, { error: 'Forbidden' });
    const content = await fs.readFile(file);
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': file.endsWith('.html') ? 'no-cache' : 'public, max-age=3600' });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch {
    return send(response, 404, { error: 'File not found. Run npm run build before starting the production server.' });
  }
});
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(Number(process.env.PORT) || 3000);
}
