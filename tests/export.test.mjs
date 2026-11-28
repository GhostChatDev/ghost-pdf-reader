import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pdfSource, safeName } from '../src/lib/export.ts';

test('PDF export is a well-formed one-page PDF with a correct xref offset', () => {
  const pdf = pdfSource('Notes: report.pdf', 'First line\nSecond (line)');
  assert.ok(pdf.startsWith('%PDF-1.4\n'));
  assert.ok(pdf.endsWith('%%EOF'));
  assert.match(pdf, /\/Count 1/);
  const xref = Number(pdf.match(/startxref\n(\d+)\n/)[1]);
  assert.equal(pdf.slice(xref, xref + 4), 'xref');
  const firstObject = Number(pdf.match(/\n(\d{10}) 00000 n /)[1]);
  assert.equal(pdf.slice(firstObject, firstObject + 7), '1 0 obj');
  assert.ok(pdf.includes('(Second \\(line\\)) Tj'), 'brackets are escaped');
});

test('PDF export replaces non-Latin characters and caps at 54 lines', () => {
  const pdf = pdfSource('Title', `café ✓\n${Array.from({ length: 80 }, (_, i) => `row ${i}`).join('\n')}`);
  assert.ok(pdf.includes('(caf? ?) Tj'));
  assert.ok(pdf.includes('(row 52) Tj'));
  assert.ok(!pdf.includes('(row 53) Tj'));
});

test('export file names are safe', () => {
  assert.equal(safeName('My Report (final).pdf'), 'My-Report-final-');
  assert.equal(safeName('.pdf'), 'document');
});
