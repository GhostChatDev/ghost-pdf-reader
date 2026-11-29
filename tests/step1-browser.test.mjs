import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

test('step 1 in a real browser: Markdown renders as formatted text and Add More opens the file picker', { timeout: 240000 }, async () => {
  const out = '.step1-dist';
  execSync(`npx vite build --outDir ${out} --emptyOutDir`, { stdio: 'pipe' });
  execSync('npx playwright-core install chromium', { stdio: 'pipe' });
  const server = createServer((req, res) => {
    let path = join(out, decodeURIComponent(req.url.split('?')[0]));
    if (!existsSync(path) || !extname(path)) path = join(out, 'index.html');
    res.setHeader('content-type', types[extname(path)] || 'application/octet-stream');
    res.end(readFileSync(path));
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const url = `http://localhost:${server.address().port}/`;
  try {
    const result = await new Promise((resolve) => {
      const child = spawn('node', ['tests/browser/step1.mjs', url]);
      let log = '';
      child.stdout.on('data', (d) => { log += d; });
      child.stderr.on('data', (d) => { log += d; });
      child.on('close', (code) => resolve({ code, log }));
    });
    assert.equal(result.code, 0, result.log);
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
});
