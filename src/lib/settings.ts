// PipReader's Settings (the owner, 30 Nov 2026): switches for drawing like Procreate, the canvas and editing, reading
// like ReadEra and listening. Kept on this device (localStorage), never sent anywhere. Defaults are how PipReader
// already works, so nothing changes until you change it. No runtime imports: the tests import this file directly.

export type PageTone = 'white' | 'sepia' | 'night';
export type Settings = {
  fingerDraws: boolean; penOnlyAfterPen: boolean; twoFingerMove: boolean; twoFingerUndo: boolean; pressure: boolean; sideButtonErases: boolean;
  pinchZoom: boolean; fitOnOpen: boolean; editTools: boolean; layers: boolean;
  keepAwake: boolean; resumeLastPage: boolean; tapEdges: boolean; pageTone: PageTone;
  followPages: boolean; showSentence: boolean;
};
type Flag = Exclude<keyof Settings, 'pageTone'>;

export const SETTINGS_KEY = 'pipreader.settings';
export const PAGE_TONES: readonly PageTone[] = ['white', 'sepia', 'night'];
export const DEFAULT_SETTINGS: Settings = {
  fingerDraws: true, penOnlyAfterPen: true, twoFingerMove: true, twoFingerUndo: true, pressure: true, sideButtonErases: true,
  pinchZoom: true, fitOnOpen: true, editTools: true, layers: true,
  keepAwake: false, resumeLastPage: true, tapEdges: false, pageTone: 'white',
  followPages: true, showSentence: true,
};

export type SettingRow = { key: keyof Settings; label: string; hint: string };
export const SETTING_GROUPS: readonly { title: string; rows: readonly SettingRow[] }[] = [
  { title: 'Drawing', rows: [
    { key: 'fingerDraws', label: 'Draw with a finger', hint: 'Off: only a pen draws, and a finger moves the page.' },
    { key: 'penOnlyAfterPen', label: 'Only the pen once it touches', hint: 'After an S Pen or Apple Pencil touches the page, a resting palm or finger never leaves a mark.' },
    { key: 'twoFingerMove', label: 'Two fingers move and zoom the page', hint: 'While drawing, erasing or painting. Off: the page stays still and two fingers draw two lines.' },
    { key: 'twoFingerUndo', label: 'Two-finger tap to undo', hint: 'Tap the page with two fingers to take back the last line, like Procreate.' },
    { key: 'pressure', label: 'Pen pressure', hint: 'Press harder for a thicker pen or pencil line. Off: one even width.' },
    { key: 'sideButtonErases', label: 'Pen side button erases', hint: 'Hold the S Pen button, or turn the pen to its eraser end, to rub out.' },
  ] },
  { title: 'Canvas and files', rows: [
    { key: 'pinchZoom', label: 'Pinch to zoom files', hint: 'Two fingers or a trackpad pinch zoom the page. Off: use the + and − buttons.' },
    { key: 'fitOnOpen', label: 'Fit each file to the screen', hint: 'Files open sized to fit. Off: they open at 100%.' },
    { key: 'editTools', label: 'Editing tools', hint: 'Draw on pages, Design page and saving a marked page. Off: a reader only.' },
    { key: 'layers', label: 'Layers', hint: 'Show layers in the drawing tools: draw on one, hide, reorder, add a photo or a background colour.' },
  ] },
  { title: 'Reading', rows: [
    { key: 'pageTone', label: 'Page colour', hint: 'White, warm sepia, or a dark page for night reading.' },
    { key: 'resumeLastPage', label: 'Open where I left off', hint: 'Each file opens on the page you read last.' },
    { key: 'tapEdges', label: 'Tap the edges to turn pages', hint: 'Tap the left or right side of the page to go back or forward.' },
    { key: 'keepAwake', label: 'Keep the screen on', hint: 'The screen stays on while a file is open, where the device allows it.' },
  ] },
  { title: 'Listening', rows: [
    { key: 'followPages', label: 'Turn pages while reading aloud', hint: 'The page follows the sentence Pip is reading.' },
    { key: 'showSentence', label: 'Show the sentence being read', hint: 'The read-aloud bar shows the words as they are spoken.' },
  ] },
];

// Only the values a setting can take; anything else (an old or broken save) is the default.
export function parseSettings(raw: string | null): Settings {
  let saved: Record<string, unknown> = {};
  try { const value = raw ? JSON.parse(raw) : {}; if (value && typeof value === 'object') saved = value; } catch { /* broken: defaults */ }
  const next: Settings = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const value = saved[key];
    if (key === 'pageTone') { if (PAGE_TONES.includes(value as PageTone)) next.pageTone = value as PageTone; }
    else if (typeof value === 'boolean') next[key as Flag] = value;
  }
  return next;
}

type Store = Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'setItem'>>;
const deviceStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
export function loadSettings(store: Store | null = deviceStore()): Settings {
  try { return parseSettings(store ? store.getItem(SETTINGS_KEY) : null); } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(settings: Settings, store: Store | null = deviceStore()): void {
  try { store?.setItem?.(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* storage full or off: kept for this visit */ }
}
