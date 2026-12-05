import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileProblem, maxFileBytesFor, maxFileLabel } from '../src/lib/search.ts';

const MB = 1024 * 1024;

// Owner (1 Dec): "some pdf or books cant see the text inside... must read all files inside".
// Big scanned books are often over 25 MB, so the limit follows the device's memory.
test('a 60 MB book opens on an 8 GB device', () => {
  assert.equal(fileProblem('scanned-book.pdf', 60 * MB, 8), '');
  assert.equal(maxFileBytesFor(8), 100 * MB);
});

test('a file over the limit is refused with a clear message naming the limit', () => {
  assert.match(fileProblem('huge.pdf', 101 * MB, 8), /smaller than 100 MB/);
  assert.match(fileProblem('book.pdf', 51 * MB, 4), /smaller than 50 MB/);
  assert.equal(fileProblem('book.pdf', 49 * MB, 4), '');
});

test('4 GB phones and devices that do not report their memory keep the safer 50 MB limit', () => {
  assert.equal(maxFileBytesFor(4), 50 * MB);
  assert.equal(maxFileBytesFor(2), 50 * MB);
  assert.equal(maxFileBytesFor(undefined), 50 * MB);
  assert.equal(maxFileLabel(8), '100 MB');
  assert.equal(maxFileLabel(undefined), '50 MB');
});

test('the size is checked before the whole file is read into memory', () => {
  const source = readFileSync(new URL('../src/lib/documents.ts', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('export async function parseDocument'));
  assert.ok(body.indexOf('fileProblem(') < body.indexOf('documentIdOf('), 'fileProblem must run before documentIdOf reads the file');
});

test('the import dialog shows the device limit, not a fixed 25 MB', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /Maximum 25 MB per file/);
  assert.match(app, /Maximum \{maxFileLabel\(\)\} per file/);
});
