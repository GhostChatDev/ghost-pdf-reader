// Copying selected page text (PdfViewer; loaded the first time text is selected): each piece of the page's text is
// its own box, so the browser glued lines together ("pter 1This page has"). Here: a space between pieces
// on one line, a line break between lines (a piece lower down, or after the empty piece pdf.js puts at a line's end).
export function joinTextParts(parts: { text: string; top: number }[]): string {
  let out = '', top = NaN, end = false;
  for (const { text, top: t } of parts) {
    if (!text) { end = true; continue; }
    if (out) out += end || Math.abs(t - top) > 2 ? '\n' : ' ';
    out += text; top = t; end = false;
  }
  return out.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
}

// The selected words inside one page's text layer; '' when none of them is selected.
export function selectionIn(box: HTMLElement): string {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return '';
  const range = selection.getRangeAt(0), parts: { text: string; top: number }[] = [];
  for (const span of Array.from(box.children) as HTMLElement[]) {
    if (!range.intersectsNode(span)) continue;
    const piece = document.createRange();
    piece.selectNodeContents(span);
    if (span.contains(range.startContainer)) piece.setStart(range.startContainer, range.startOffset);
    if (span.contains(range.endContainer)) piece.setEnd(range.endContainer, range.endOffset);
    parts.push({ text: piece.toString(), top: span.getBoundingClientRect().top });
  }
  return joinTextParts(parts);
}

// The selected words of every page shown, top to bottom: a selection across two pages copies both pages' parts.
export function selectedPageText(): string {
  return (Array.from(document.querySelectorAll('.pdf-text')) as HTMLElement[]).map(selectionIn).filter(Boolean).join('\n');
}

// Cmd/Ctrl+C on page text puts these words on the clipboard as plain text (one listener for every page shown).
let watching = false;
export function watchCopy() {
  if (watching) return;
  watching = true;
  document.addEventListener('copy', (event) => {
    const text = selectedPageText();
    if (text && event.clipboardData) { event.preventDefault(); event.clipboardData.setData('text/plain', text); }
  });
}
