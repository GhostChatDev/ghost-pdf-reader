// What Pip's AI can do (the owner, 29 Nov 2026), and which tasks are light. Ghost Chat decides free or paid from the
// task (lib/reader/ask.ts there): light tasks use the day's free messages (20, shared with Ghost Chat since 30 Nov 2026); heavy ones use the Ghost Chat balance, or
// give a short free preview without it. Boardy's direction: help someone reading in a language that isn't theirs.
export type TaskId = 'ask' | 'explain' | 'simple' | 'my-language' | 'hard-words' | 'summary' | 'key-info' | 'flashcards' | 'quiz' | 'study-guide' | 'outline' | 'translate' | 'deadlines' | 'duties' | 'reply';
export type AiTask = { id: TaskId; label: string; prompt: string; light: boolean; language?: boolean };

export const ACTIONS: AiTask[] = [
  { id: 'simple', label: 'Explain simply', prompt: 'Explain this text in simple, plain words that a learner can follow. Keep the page citations.', light: true },
  { id: 'my-language', label: 'Explain in my language', prompt: 'Explain this text in {language}, in simple words. Keep the page citations.', light: true, language: true },
  { id: 'hard-words', label: 'Hard words', prompt: 'List the hard or technical words in this text, each with a short, simple meaning and its page.', light: true },
  { id: 'key-info', label: 'Find key information', prompt: 'Find names, dates, definitions, decisions, and action items, with their pages.', light: false },
  { id: 'deadlines', label: 'Dates and deadlines', prompt: 'List every date and deadline in this text, what is due by then, and its page.', light: false },
  { id: 'duties', label: 'Who must do what', prompt: 'List who must do what in this text: each person or party and their duties, with pages.', light: false },
  { id: 'reply', label: 'Draft a reply', prompt: 'Draft a short, polite reply to this letter or message that answers what it asks for.', light: false },
  { id: 'flashcards', label: 'Create flashcards', prompt: 'Create flashcards (question and answer) using only the supplied text, with pages.', light: false },
  { id: 'quiz', label: 'Create a quiz', prompt: 'Create quiz questions with their answers using only the supplied text, with pages.', light: false },
  { id: 'study-guide', label: 'Create a study guide', prompt: 'Create a study guide using only the supplied text, with pages.', light: false },
  { id: 'outline', label: 'Make an outline', prompt: 'Make an outline of the supplied text and extract its headings, with pages.', light: false },
  { id: 'translate', label: 'Translate', prompt: 'Translate the supplied text into {language}, keeping the page citations.', light: false, language: true },
];

export const LIGHT_TASKS: ReadonlySet<TaskId> = new Set<TaskId>(['ask', 'explain', ...ACTIONS.filter((a) => a.light).map((a) => a.id)]);
export const taskFor = (id: string): AiTask | undefined => ACTIONS.find((a) => a.id === id);

// The pages an answer cites ("(page 2)", "pages 1 and 2", "p. 3"), in the order it cites them, once each, if Pip read
// them. An answer that names no page it read (a greeting) gets none (the owner, 1 Dec 2026: "greet warmly without page
// chips"); the pages Pip read stay under "Check the source". Ask Pip's chips open these pages.
export function citedPages(answer: string, read: number[]): number[] {
  const known = new Set(read);
  const cited: number[] = [];
  // Also "pp. 2-3" and other languages (Pip answers "in your language"): página, pagina, Seite, страница, 第2页, 2ページ.
  for (const m of answer.matchAll(/(?<![\p{L}\d])(?:pages?|pp?\.|p[aá]gin[aei]s?|seiten?|страниц\p{L}*)\s*((?:\d+(?:\s*(?:,|and|&|-|–|y|et|e|und|и)\s*)?)+)|第?\s*(\d+)\s*(?:[页頁쪽]|ページ|페이지)/giu)) {
    for (const n of (m[1] ?? m[2]).match(/\d+/g) ?? []) {
      const page = Number(n);
      if (known.has(page) && !cited.includes(page)) cited.push(page);
    }
  }
  return cited;
}
