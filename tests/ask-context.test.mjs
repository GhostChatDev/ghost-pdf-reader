// Ask Pip on a French worksheet (the owner, 1 Dec 2026, screenshot 6b610562): "whats the best exercise to it" got only
// "the excerpts don't answer it". Pip was sent the question and six excerpts, nothing about the document, never the
// page on screen, and "exercise" never matched "exercice", so pages 1-6 went and the open page was left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pages = (count, text = (n) => `Texte de la page ${n}.`) => Array.from({ length: count }, (_, i) => ({ page: i + 1, text: text(i + 1) }));

test('the question carries what the document is and the page on screen', async () => {
  const host = 'https://ghostchat.tech';
  const posted = [];
  globalThis.window = { parent: { postMessage: (message) => posted.push(message) }, addEventListener() {}, removeEventListener() {} };
  const stop = new AbortController();
  const asked = [];
  try {
    const { askThroughGhostChat } = await import('../src/lib/ghostchat.ts');
    const doc = { name: 'Fiche de français.pdf', kind: 'pdf', pages: 9, page: 7 };
    asked.push(askThroughGhostChat(host, 'whats the best exercise to it', [{ page: 7, text: 'Exercice 3' }], stop.signal, 'ask', undefined, doc));
    assert.deepEqual(posted.at(-1).doc, doc);
    asked.push(askThroughGhostChat(host, 'Hi', [{ page: 1, text: 'Bonjour' }], stop.signal));
    assert.equal('doc' in posted.at(-1), false, 'no document facts given, none sent');
  } finally {
    stop.abort(); // stop waiting for answers that never come
    await Promise.allSettled(asked);
    delete globalThis.window;
  }
});

test('the open page and the pages either side are always among the excerpts, the open page first', async () => {
  const { pickExcerpts } = await import('../src/lib/ask-context.ts');
  const picked = pickExcerpts(pages(12), 'what does it say', 7).map((c) => c.page);
  assert.equal(picked[0], 7);
  for (const page of [6, 7, 8]) assert.ok(picked.includes(page), `page ${page} in ${picked}`);
  assert.ok(picked.length <= 6);
  assert.deepEqual(pickExcerpts(pages(3), 'hello', 1).map((c) => c.page).slice(0, 2), [1, 2], 'page 1 has no page before it');
});

test('"exercise" finds "exercice", without accents and by the word stem', async () => {
  const { pickExcerpts } = await import('../src/lib/ask-context.ts');
  const book = pages(10, (n) => n === 9 ? 'Exercice 4 : complétez les phrases.' : `Lecture, page ${n}.`);
  assert.ok(pickExcerpts(book, 'whats the best exercise to it', 1).slice(0, 4).some((c) => c.page === 9), 'the exercise page is among the first four (what the free model reads)');
  const accents = pages(10, (n) => n === 8 ? 'Le théâtre de Molière.' : `Lecture, page ${n}.`);
  assert.ok(pickExcerpts(accents, 'theatre', 1).slice(0, 4).some((c) => c.page === 8), 'theatre finds théâtre');
});

test('the panel is told the page on screen and sends the document facts', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const panel = readFileSync('src/components/AskDocumentPanel.tsx', 'utf8');
  assert.ok(/<AskDocumentPanel [^>]*page=\{page\}/.test(app), 'App.tsx passes page={page} to the panel');
  assert.ok(/pickExcerpts\(/.test(panel), 'the panel picks excerpts with pickExcerpts');
  assert.ok(/name: document\.name, kind: document\.kind, pages: document\.pageCount, page/.test(panel), 'the panel sends the document facts');
});

test('a word inside a longer word still counts: Chinese without spaces, German compounds (as before this change)', async () => {
  const { pickExcerpts } = await import('../src/lib/ask-context.ts');
  const zh = pages(20, (n) => n === 15 ? '第四部分。这是一个语法练习，请完成下列句子。' : `第${n}页的阅读内容。`);
  assert.ok(pickExcerpts(zh, '语法练习', 1).slice(0, 4).some((c) => c.page === 15), '语法练习 is found inside a Chinese sentence');
  const de = pages(20, (n) => n === 15 ? 'Der Mietvertrag endet nach zwei Jahren.' : `Seite ${n} Text.`);
  assert.ok(pickExcerpts(de, 'Vertrag kündigen', 1).slice(0, 4).some((c) => c.page === 15), 'Vertrag is found inside Mietvertrag');
});

// Review fix (3 Dec 2026): each question now also sends the file name, its page count and the open page (`doc`). What
// the reader agrees to, and the privacy notice, must say so: they said only excerpts were sent.
test('the consent box and the privacy notice say the file name is sent too', () => {
  const panelSrc = readFileSync('src/components/AskDocumentPanel.tsx', 'utf8');
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(panelSrc, /const doc: DocFacts = \{ name: document\.name/, 'the question carries the file name');
  assert.match(panelSrc, /I agree to send document excerpts and the file name for AI processing\./);
  assert.match(app, /<h3>Document AI<\/h3><p>[^<]*excerpts, with the file name, its page count and the page you are on,/);
  assert.match(app, /<h3>Ask AI<\/h3><p>[^<]*only the parts of a document Pip needs, its file name and page count are sent/);
});
