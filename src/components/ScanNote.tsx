import { scanNote } from '../lib/scan-note';

// Loaded only when a PDF page has no text or a PDF is searched, so the reader's first load doesn't grow.
export default function ScanNote({ text, page }: { text: string; page?: number }) {
  const note = page ? 'This page is a scanned picture, so search, read aloud and Ask Pip can’t read its words.' : scanNote(text);
  return note ? <p className="scan-notice" role="note">{note}</p> : null;
}
