// Stable document key derived from content, not a random UUID.
// The same file re-opened in the same session produces the same key, so
// annotations and chat history can be matched to it.
export function documentKey(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let hash = 5381;
  for (let i = 0; i < view.length; i++) hash = ((hash << 5) + hash + view[i]) >>> 0;
  return hash.toString(36);
}

// Session-scoped storage helpers. Data lives only for the lifetime of this tab,
// matching the privacy notice that files are not retained after the tab closes.
export function sessionGet<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}

export function sessionSet(key: string, value: unknown): void {
  try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* quota */ }
}

export type ChatMessage = { role: 'user' | 'assistant'; text: string; sources: { page: number }[] };
