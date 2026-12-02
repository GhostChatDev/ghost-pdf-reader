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

// Review fix: with no fallback, an answer that names its page in another way or another language must still get its
// chip (before #73 it got every page Pip read; with #73 alone it got none). Pip answers "in your language".
test('a page named as "pp." or in another language still gets its chip', () => {
  const read = [1, 2, 3];
  assert.deepEqual(citedPages('See pp. 2-3.', read), [2, 3]);
  assert.deepEqual(citedPages('La respuesta está en la página 2.', read), [2]);
  assert.deepEqual(citedPages('A resposta está nas páginas 1 e 3.', read), [1, 3]);
  assert.deepEqual(citedPages('La risposta è a pagina 2.', read), [2]);
  assert.deepEqual(citedPages('Die Antwort steht auf Seite 2.', read), [2]);
  assert.deepEqual(citedPages('Voir les pages 1 et 3.', read), [1, 3]);
  assert.deepEqual(citedPages('Ответ на странице 2.', read), [2]);
  assert.deepEqual(citedPages('答案在第2页。', read), [2]);
  assert.deepEqual(citedPages('答えは3ページにあります。', read), [3]);
  assert.deepEqual(citedPages('답은 2페이지에 있습니다.', read), [2]);
});

test('words that only end like "page" are not page names', () => {
  assert.deepEqual(citedPages('Step. 2 is the homepage 3 of the webpages 1.', [1, 2, 3]), []);
});
