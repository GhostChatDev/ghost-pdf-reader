// The owner: "users can select where to listen to". Select some page text, press "Read from here", and the reading
// starts at the sentence holding the start of the selection: mid-sentence, across a line break, or the next one.
// The real-browser half is in tests/browser/read-aloud.mjs (select text on page 2, Read from here, hear page 2 on).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as speech from '../src/lib/speech.ts';

const doc = 'Page 1\nFirst page opens here. It has two sentences.\n\nPage 2\nThe second page\nfollows on. Then a last one here.\n\nPage 3\nThird and last page!\n\n';

test('the sentence holding the selection is found: whole, mid-sentence, across a line break', () => {
  assert.equal(typeof speech.sentenceAt, 'function', 'speech.ts has a sentenceAt(sentences, page, selection)');
  const all = speech.sentencesFrom(doc, 1);
  const at = (page, text) => all[speech.sentenceAt(all, page, text)]?.text;
  assert.equal(at(1, 'It has two sentences.'), 'It has two sentences.');
  assert.equal(at(1, 'two sent'), 'It has two sentences.', 'mid-sentence');
  assert.equal(at(2, 'second page\nfollows'), 'The second page follows on.', 'a selection across a line break');
  assert.equal(at(2, 'pagefollows'), 'The second page follows on.', 'text-layer spans joined without a space');
  assert.equal(at(2, 'on. Then a last'), 'The second page follows on.', 'a selection over two sentences starts at the first');
  assert.equal(at(2, 'THEN A LAST'), 'Then a last one here.', 'case does not matter');
});

test('the same words on another page are not picked: the selection page counts', () => {
  const twice = 'Page 1\nSame words. Other.\n\nPage 2\nIntro. Same words.\n\n';
  const all = speech.sentencesFrom(twice, 1);
  assert.deepEqual(all[speech.sentenceAt(all, 2, 'Same words')], { page: 2, text: 'Same words.' });
});

test('text that is not found starts at the page, never at sentence 1 of the book', () => {
  const all = speech.sentencesFrom(doc, 1);
  assert.equal(speech.sentenceAt(all, 3, 'nowhere at all'), all.findIndex((s) => s.page === 3));
  assert.equal(speech.sentenceAt(all, 2, '   '), all.findIndex((s) => s.page === 2));
});

test('the selection bar has Read from here, and App opens the bar there', () => {
  const viewer = readFileSync('src/components/PdfViewer.tsx', 'utf8');
  const bar = viewer.match(/selection-bar">([\s\S]*?)<\/div>\}/)?.[1] ?? '';
  assert.match(bar, />Read from here</, 'the selection bar has a Read from here button');
  assert.match(bar, /onReadFrom(\?\.)?\(page, selected\)/, 'it hands over the page and the selected text');
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /onReadFrom=\{/, 'App listens for Read from here');
  assert.match(app, /<ReadAloudBar key=\{`read-\$\{active\.id\}`\}.*\bstart=\{readFrom\}/, 'App gives the bar where to start');
});

test('the bar starts at the chosen sentence, not at the first one of the page', () => {
  const bar = readFileSync('src/components/ReadAloudBar.tsx', 'utf8');
  assert.match(bar, /sentenceAt\(/, 'the bar looks the sentence up');
  assert.ok(!/r\.start\(0,/.test(bar), 'the bar always started at r.start(0, ...)');
});
