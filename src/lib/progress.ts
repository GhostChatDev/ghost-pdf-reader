// How far you are in a book and when you last read it, for the home screen's "Continue your reading journey" and the
// library (the owner's mockups, 30 Nov 2026). No runtime imports: the tests load this file directly.

export function readingProgress(lastPage: number | undefined, pageCount: number): { percent: number; label: string; pages: string } {
  const total = Math.max(1, pageCount || 1);
  const page = Math.min(total, Math.max(1, lastPage ?? 1));
  const percent = Math.round((page / total) * 100);
  return { percent, label: page >= total ? 'Finished' : `${percent}% complete`, pages: `Page ${page} of ${total}` };
}

export function timeAgo(at: number | undefined, now = Date.now()): string {
  if (!at) return '';
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  if (hours < 48) return 'yesterday';
  return `${Math.floor(hours / 24)} days ago`;
}

// The book opened last first; books never opened keep their order, after the opened ones.
export function recentFirst<T extends { openedAt?: number }>(docs: readonly T[]): T[] {
  const opened = docs.filter((d) => d.openedAt).sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0));
  return [...opened, ...docs.filter((d) => !d.openedAt)];
}

// A text file (TXT, MD, DOCX) is one "page": it has no page progress to show (it would always read "Finished").
export function progressFor(doc: { kind: string; lastPage?: number; pageCount: number }) {
  return doc.kind === 'pdf' ? readingProgress(doc.lastPage, doc.pageCount) : null;
}
