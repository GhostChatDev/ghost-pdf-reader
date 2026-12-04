// "Recent files" on the home screen: the last files opened, newest first, kept on this device (localStorage) and never
// sent anywhere. Only the id, the name and when it was opened: the file itself stays in the library's own storage.
// No runtime imports: the tests load this file directly.

export type RecentFile = { id: string; name: string; openedAt: number };
export const RECENTS_KEY = 'pipreader.recents';
export const RECENTS_MAX = 8;

type Store = Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'setItem'>>;
const deviceStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

// Opening a file again moves it to the top; it never makes a second row.
export function addRecent(list: readonly RecentFile[], file: RecentFile): RecentFile[] {
  return [file, ...list.filter((item) => item.id !== file.id)].slice(0, RECENTS_MAX);
}

export const clearRecents = (): RecentFile[] => [];

// Only well-formed rows; an old or broken save is an empty list.
export function parseRecents(raw: string | null): RecentFile[] {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(value)) return [];
    return value
      .filter((row): row is RecentFile => Boolean(row) && typeof row.id === 'string' && typeof row.name === 'string' && typeof row.openedAt === 'number')
      .slice(0, RECENTS_MAX);
  } catch { return []; }
}

export function loadRecents(store: Store | null = deviceStore()): RecentFile[] {
  try { return parseRecents(store ? store.getItem(RECENTS_KEY) : null); } catch { return []; }
}
export function saveRecents(list: readonly RecentFile[], store: Store | null = deviceStore()): void {
  try { store?.setItem?.(RECENTS_KEY, JSON.stringify(list)); } catch { /* storage full or off: kept for this visit */ }
}
