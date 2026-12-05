// Ask Pip's page chips point to the pages the answer cites ("Applications close on 3 March (page 2)" → Page 2), not
// every page Pip read; an answer that names no page gets no chips (the owner, 1 Dec 2026: "greet warmly without page
// chips"; tests/cited-pages.test.mjs). The owner's mockups: "every answer points to its source page so you can check it".
import test from 'node:test';
import assert from 'node:assert/strict';
import { citedPages } from '../src/lib/ai-tasks.ts';

test('the pages an answer cites, in the order it cites them, once each', () => {
  assert.deepEqual(citedPages('Applications close on 3 March (page 2).', [1, 2, 3]), [2]);
  assert.deepEqual(citedPages('See page 3, then pages 1 and 2. Page 3 again (p. 2).', [1, 2, 3]), [3, 1, 2]);
  assert.deepEqual(citedPages('Q: How? A: Mitosis (Page 12).', [12, 13]), [12]);
});

test('a page the answer names that Pip never read is left out; no page named: no chips', () => {
  assert.deepEqual(citedPages('As on page 99, and page 2.', [1, 2, 3]), [2]);
  assert.deepEqual(citedPages('A short answer with no page.', [3, 1]), []);
});

test('the free wording is the same everywhere: 20 free messages a day, shared with Ghost Chat', async () => {
  const { readFileSync } = await import('node:fs');
  const panel = readFileSync('src/components/AskDocumentPanel.tsx', 'utf8');
  assert.match(panel, /20 free messages a day<\/b>, shared with Ghost Chat/);
  assert.match(panel, /free message\$\{meta\.freeLeft === 1 \? '' : 's'\} left today/);
  assert.doesNotMatch(panel, /free light questions|free question/, 'no old wording');
});
