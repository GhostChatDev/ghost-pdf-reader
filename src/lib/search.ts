export const extensions = ['pdf', 'txt', 'md', 'markdown', 'docx', 'csv', 'xlsx'];
export const maxFileBytes = 25 * 1024 * 1024;

// Returns the error message shown before a file is read, or '' when it may be opened.
export function fileProblem(name: string, size: number) {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  if (!name.includes('.') || !extensions.includes(extension)) return `“${name}” isn’t supported. Choose PDF, TXT, MD, DOCX, CSV or XLSX. Other file types need a converter before PipReader can read them.`;
  if (size > maxFileBytes) return 'Files must be smaller than 25 MB.';
  return '';
}

function searchExpression(query: string) {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
}

export function matchingPage(text: string, query: string, occurrence: number) {
  if (!query.trim()) return 1;
  const match = [...text.matchAll(searchExpression(query))][occurrence];
  if (!match) return 1;
  const markers = [...text.slice(0, match.index).matchAll(/(?:^|\n)Page (\d+)\n/g)];
  return Number(markers.at(-1)?.[1] ?? 1);
}

export function matchingSnippets(text: string, query: string) {
  if (!query.trim()) return [];
  return [...text.matchAll(searchExpression(query))].slice(0, 30).map((match) => {
    const start = Math.max(0, match.index - 80);
    const end = Math.min(text.length, match.index + match[0].length + 120);
    return text.slice(start, end).replace(/\s+/g, ' ');
  });
}
