// Pages with no text at all are blank or scanned pictures: they show, but search, read aloud and Ask Pip can't read them.
export function scannedPages(text: string) {
  return text.split(/(?:^|\n)Page \d+\n/).slice(1).flatMap((words, index) => (words.trim() ? [] : [index + 1]));
}

// Search's note for a book with scanned pages ('' when every page has text).
export function scanNote(text: string) {
  const scanned = scannedPages(text), total = (text.match(/(?:^|\n)Page \d+\n/g) ?? []).length;
  if (!scanned.length) return '';
  if (scanned.length === total) return 'This book has no readable text (it’s probably scanned pictures), so search can’t find its words.';
  return `${scanned.length} of ${total} pages have no readable text (blank or scanned pictures), so search can’t find words on them (pages ${scanned.slice(0, 5).join(', ')}${scanned.length > 5 ? '…' : ''}).`;
}
