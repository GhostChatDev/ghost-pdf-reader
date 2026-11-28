export type AiMode = 'ask' | 'summary' | 'explain';
export type AiResult = { answer: string; pages: number[]; model?: string; truncated?: boolean };

export type SourceChunk = { text: string; page: number };

export function splitDocument(text: string): SourceChunk[] {
  const chunks: SourceChunk[] = [];
  const pages = text.split(/(?:^|\n)Page (\d+)\n/).slice(1);
  const sources = pages.length
    ? Array.from({ length: pages.length / 2 }, (_, index) => ({ page: Number(pages[index * 2]), text: pages[index * 2 + 1] }))
    : [{ page: 1, text }];
  for (const source of sources) {
    for (let offset = 0; offset < source.text.length; offset += 6000) {
      const part = source.text.slice(offset, offset + 6000).trim();
      if (part) chunks.push({ text: part, page: source.page });
    }
  }
  return chunks;
}

function relevantChunks(chunks: SourceChunk[], question: string) {
  const words = question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return chunks.map((chunk, index) => ({
    chunk,
    index,
    score: words.reduce((total, word) => total + (chunk.text.toLowerCase().includes(word) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 8).map(({ chunk }) => chunk);
}

async function requestAnswer(question: string, chunks: SourceChunk[], signal: AbortSignal): Promise<AiResult> {
  const response = await fetch('/api/ask-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, chunks }),
    signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The document question could not be answered.');
  if (typeof data.answer !== 'string') throw new Error('The AI service returned an unreadable answer.');
  return { answer: data.answer, pages: [...new Set(chunks.map((chunk) => chunk.page))], model: data.model, truncated: data.truncated };
}

export async function askDocument(text: string, question: string, mode: AiMode, signal: AbortSignal): Promise<AiResult> {
  const chunks = splitDocument(text);
  if (!chunks.length) throw new Error('This document has no searchable text. Scanned pages need OCR before AI can read them.');
  if (mode === 'ask') return requestAnswer(question, relevantChunks(chunks, question), signal);

  const answers: AiResult[] = [];
  const groups = mode === 'explain' ? [relevantChunks(chunks, question).slice(0, 2)] : Array.from({ length: Math.ceil(chunks.length / 4) }, (_, index) => chunks.slice(index * 4, index * 4 + 4));
  for (const group of groups) answers.push(await requestAnswer(question, group, signal));
  if (answers.length === 1) return answers[0];
  const combined = answers.map((answer, index) => ({ page: answers[index].pages[0], text: `Batch ${index + 1}, source pages ${answer.pages.join(', ')}:\n${answer.answer}` }));
  const final = await requestAnswer('Combine these partial summaries into one concise, accurate summary. Keep source page citations.', combined, signal);
  return { ...final, pages: [...new Set(answers.flatMap((answer) => answer.pages))] };
}
