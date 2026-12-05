import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileProblem, matchingPage, matchingSnippets } from '../src/lib/search.ts';

const pdfText = 'Page 1\nIntro about ghosts.\n\nPage 2\nNothing here.\n\nPage 3\nThe ghost budget is 42.\n\n';

test('search finds a match on a later PDF page and reports that page', () => {
  assert.equal(matchingPage(pdfText, 'budget', 0), 3);
  assert.equal(matchingPage(pdfText, 'ghost', 0), 1);
  assert.equal(matchingPage(pdfText, 'ghost', 1), 3);
});

test('search is case-insensitive and treats regex characters literally', () => {
  assert.equal(matchingSnippets(pdfText, 'BUDGET').length, 1);
  assert.equal(matchingSnippets('a (b) c', '(b)').length, 1);
  assert.equal(matchingSnippets('abc', '.*').length, 0);
});

test('empty and missing searches return nothing and page 1', () => {
  assert.deepEqual(matchingSnippets(pdfText, '   '), []);
  assert.equal(matchingPage(pdfText, 'absent', 0), 1);
  assert.equal(matchingPage(pdfText, '', 0), 1);
});

test('unsupported and oversized files are refused with clear messages', () => {
  assert.match(fileProblem('scan.tiff', 10), /isn’t supported/);
  assert.match(fileProblem('README', 10), /isn’t supported/);
  assert.match(fileProblem('big.pdf', 101 * 1024 * 1024, 8), /smaller than 100 MB/);
  assert.equal(fileProblem('Report.PDF', 1000), '');
  assert.equal(fileProblem('sheet.xlsx', 1000), '');
});
