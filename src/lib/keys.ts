// Undo and redo from the keyboard, like Procreate on an iPad keyboard and like every desktop app: Cmd+Z (Mac, iPad) or
// Ctrl+Z (Windows, Android) undoes; Cmd+Shift+Z, Ctrl+Shift+Z and Ctrl+Y redo. Alt changes the meaning, so it is left.
type Keys = { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean };

export function undoRedoKey(event: Keys): 'undo' | 'redo' | '' {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return '';
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && !event.shiftKey) return 'redo';
  return '';
}
