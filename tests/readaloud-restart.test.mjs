// The owner: "when i click buttons the sounds go back to the first sentence of the pdf". Two causes:
// 1. The read-aloud bar and the Ask Pip panel are siblings in App.tsx. With the SAME React key, closing Ask Pip
//    makes React start a second bar (reading again from sentence 1) and leaves the old one frozen under it.
// 2. Play after "Finished" ran the queue again from its first sentence, i.e. the page where the reading began.
// The real-browser half of this is tests/browser/read-aloud.mjs (one bar after Ask Pip opens and closes; play after
// Finished reads the page on screen).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/App.tsx', 'utf8');
const bar = readFileSync('src/components/ReadAloudBar.tsx', 'utf8');

test('the read-aloud bar and the Ask Pip panel never share a React key', () => {
  const read = app.match(/<ReadAloudBar key=\{([^}]+)\}/)?.[1];
  const ask = app.match(/<AskDocumentPanel key=\{([^}]+)\}/)?.[1];
  assert.ok(read && ask, 'both still keyed by the document, so a new document starts fresh');
  assert.notEqual(read, ask, `both are key={${read}}`);
});

test('play after Finished reads from the page on screen, not from where the reading began', () => {
  const finished = bar.match(/else if \(finished\) \{([^}]*)\}/)?.[1];
  assert.ok(finished, 'the Finished branch of play is still there');
  assert.ok(!/r\.start\(0/.test(finished), 'Finished -> r.start(0) replays from the first queued sentence');
  assert.match(finished, /setFrom\(/, 'Finished -> read again from the page shown');
  assert.match(finished, /\bpage\b/, 'the page on screen is where it starts');
});
