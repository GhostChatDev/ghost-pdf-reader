// Ask Pip's page chips ("Page 2 · Tap to view") show only the pages an answer names. The owner, 1 Dec 2026: Pip should
// "greet warmly without page chips". Before this, an answer that named no page (a greeting, "Hi! How can I help?")
// got a chip for every page Pip had read, which looked like Pip was pointing at pages it never talked about. The pages
// it read are still listed under "Check the source".
import test from 'node:test';
import assert from 'node:assert/strict';
import { citedPages } from '../src/lib/ai-tasks.ts';

test('an answer that names no page gives no page chips', () => {
  assert.deepEqual(citedPages('Hi! I’m Pip. Ask me anything about this document.', [1, 2, 3]), []);
  assert.deepEqual(citedPages('A short answer with no page.', [3, 1]), []);
});

test('an answer that names only pages Pip never read gives no page chips', () => {
  assert.deepEqual(citedPages('See page 99.', [1, 2]), []);
});

test('an answer that names a page still gets that chip', () => {
  assert.deepEqual(citedPages('Exercise 3 is on page 2.', [1, 2, 3]), [2]);
});
