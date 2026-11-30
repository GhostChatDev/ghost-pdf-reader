import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileProblem, extensions } from '../src/lib/search.ts';

test('Markdown and common text formats are accepted', () => {
  for (const name of ['notes.md', 'readme.markdown', 'data.json', 'page.html', 'app.py', 'log.log', 'subs.srt', 'config.yaml']) {
    assert.equal(fileProblem(name, 100), '', `${name} should open`);
  }
});

test('binary formats still get a clear message', () => {
  for (const name of ['photo.heic', 'clip.mp4', 'archive.zip']) {
    assert.match(fileProblem(name, 100), /isn’t supported/);
  }
  assert.ok(!extensions.includes('zip'));
});

test('Office parsers are loaded on demand, not in the first bundle', () => {
  const src = readFileSync(new URL('../src/lib/documents.ts', import.meta.url), 'utf8');
  assert.ok(!/^import .* from 'mammoth'/m.test(src));
  assert.ok(!/^import .* from 'xlsx'/m.test(src));
  assert.ok(src.includes("import('mammoth')") && src.includes("import('xlsx')"));
});

test('reference screens: welcome eyebrow, journey card, page citation links', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const ask = readFileSync(new URL('../src/components/AskDocumentPanel.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('Meet Pip, your reading buddy'));
  // The journey card is its own component since 30 Nov 2026 (the owner's mockups): the home screen shows it.
  const journey = readFileSync(new URL('../src/components/ContinueReading.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('<ContinueReading ') && journey.includes('Continue your reading journey'));
  assert.ok(ask.includes('Tap to view'));
});
