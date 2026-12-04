// The one list of Pro features. Everything not listed here stays free,
// including reading PDFs, pictures and Markdown.
export const PRO_FEATURES = [
  { id: 'ask-pip', label: 'Ask Pip: questions, summaries and explanations' },
  { id: 'save-notes', label: 'Save notes and answers as TXT or PDF' },
] as const;

export type ProFeatureId = (typeof PRO_FEATURES)[number]['id'];

export function isProFeature(id: string): boolean {
  return PRO_FEATURES.some((feature) => feature.id === id);
}
