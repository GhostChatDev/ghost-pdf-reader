// Home and library like the owner's mockups (30 Nov 2026): "Continue your reading journey" with the book you read last,
// how far you are (a bar, "Page 124 of 368"), when you last read it ("2 hours ago"), and your other books with "20%
// complete" or "Finished" (src/lib/progress.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readingProgress, recentFirst, timeAgo } from '../src/lib/progress.ts';

test('how far you are in a book', () => {
  assert.deepEqual(readingProgress(124, 368), { percent: 34, label: '34% complete', pages: 'Page 124 of 368' });
  assert.deepEqual(readingProgress(368, 368), { percent: 100, label: 'Finished', pages: 'Page 368 of 368' });
  assert.deepEqual(readingProgress(1, 1), { percent: 100, label: 'Finished', pages: 'Page 1 of 1' }, 'a one-page file you opened is read');
  assert.deepEqual(readingProgress(undefined, 10), { percent: 10, label: '10% complete', pages: 'Page 1 of 10' });
  assert.deepEqual(readingProgress(50, 10), { percent: 100, label: 'Finished', pages: 'Page 10 of 10' }, 'never past the end');
});

test('when you last read it, in plain words', () => {
  const now = Date.UTC(2026, 10, 30, 12, 0, 0);
  const ago = (ms) => timeAgo(now - ms, now);
  assert.equal(ago(20_000), 'just now');
  assert.equal(ago(5 * 60_000), '5 minutes ago');
  assert.equal(ago(60 * 60_000), '1 hour ago');
  assert.equal(ago(2 * 3_600_000), '2 hours ago');
  assert.equal(ago(30 * 3_600_000), 'yesterday');
  assert.equal(ago(3 * 86_400_000), '3 days ago');
  assert.equal(timeAgo(undefined, now), '');
});

test('the book you opened last comes first; never-opened ones keep their order after', () => {
  const docs = [{ id: 'a', openedAt: 100 }, { id: 'b' }, { id: 'c', openedAt: 300 }, { id: 'd' }];
  assert.deepEqual(recentFirst(docs).map((d) => d.id), ['c', 'a', 'b', 'd']);
});

// Review, 30 Nov 2026: a text file (TXT, MD, DOCX) is one "page", so it showed "Finished" with a full bar as soon as it
// was imported. A text file has no page progress: no bar, and it's called a text document.
test('a text file shows no page progress; a PDF does', async () => {
  const { progressFor } = await import('../src/lib/progress.ts');
  assert.equal(progressFor({ kind: 'text', lastPage: 1, pageCount: 1 }), null);
  assert.deepEqual(progressFor({ kind: 'pdf', lastPage: 2, pageCount: 4 }), { percent: 50, label: '50% complete', pages: 'Page 2 of 4' });
});
