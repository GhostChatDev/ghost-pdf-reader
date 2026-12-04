// Light, Dark or System. System follows the phone's own setting and changes with it. Kept on this device
// (localStorage). No runtime imports: the tests load this file directly.

export type ThemeChoice = 'light' | 'dark' | 'system';
export const THEME_CHOICES: readonly ThemeChoice[] = ['light', 'dark', 'system'];
export const THEME_CHOICE_KEY = 'pipreader.themeChoice';

type Store = Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'setItem'>>;
const deviceStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export function parseThemeChoice(raw: string | null): ThemeChoice {
  return THEME_CHOICES.includes(raw as ThemeChoice) ? (raw as ThemeChoice) : 'system';
}
export function resolveTheme(choice: ThemeChoice, phoneIsDark: boolean): 'light' | 'dark' {
  return choice === 'system' ? (phoneIsDark ? 'dark' : 'light') : choice;
}
export function loadThemeChoice(store: Store | null = deviceStore()): ThemeChoice {
  try { return parseThemeChoice(store ? store.getItem(THEME_CHOICE_KEY) : null); } catch { return 'system'; }
}
export function saveThemeChoice(choice: ThemeChoice, store: Store | null = deviceStore()): void {
  try { store?.setItem?.(THEME_CHOICE_KEY, choice); } catch { /* storage full or off: kept for this visit */ }
}
