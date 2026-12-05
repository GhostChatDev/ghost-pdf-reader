// Which parts of the document Pip reads for a question (the owner, 1 Dec 2026, a French worksheet: "whats the best
// exercise to it" got "the excerpts don't answer it"). Loaded only when a question is asked, so the first load stays small.
// The page on screen comes first, then the best matches, then the pages either side of it: Ghost Chat's free model reads
// only the first four. Words match without accents and by their stem, so "exercise" finds "exercice", "theatre" "théâtre".
type Chunk = { page: number; text: string };

const SKIP = new Set(['the', 'and', 'for', 'are', 'was', 'what', 'whats', 'this', 'that', 'with', 'how', 'you', 'its', 'can', 'does', 'about', 'from', 'which', 'who', 'why', 'when', 'where']);
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// A word's stem: long words lose up to three letters at the end (exercise, exercice, exercises → exerc, exerci).
const stem = (word: string) => word.length > 5 ? word.slice(0, Math.max(5, word.length - 3)) : word;
const words = (text: string) => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];

export function pickExcerpts(chunks: Chunk[], question: string, openPage = 0, limit = 6): Chunk[] {
  const terms = Array.from(new Set(words(question).filter((w) => w.length >= 3 && !SKIP.has(w)).map(stem)));
  const scored = chunks.map((chunk, index) => {
    // Anywhere in the text, not only at a word's start: Chinese has no spaces, German joins words (Mietvertrag).
    const own = plain(chunk.text);
    const score = terms.reduce((total, term) => total + (own.includes(term) ? 1 : 0), 0);
    return { chunk, index, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const firstOf = (page: number) => chunks.find((chunk) => chunk.page === page);
  const picked: Chunk[] = [];
  const add = (chunk?: Chunk) => { if (chunk && picked.length < limit && !picked.includes(chunk)) picked.push(chunk); };
  add(firstOf(openPage));
  for (const { chunk } of scored.filter((s) => s.score > 0).slice(0, 2)) add(chunk);
  add(firstOf(openPage - 1));
  add(firstOf(openPage + 1));
  for (const { chunk } of scored) add(chunk);
  return picked;
}
