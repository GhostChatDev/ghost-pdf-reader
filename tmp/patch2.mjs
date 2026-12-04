import { readFileSync, writeFileSync } from 'node:fs';
let s = readFileSync('src/App.tsx', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
rep("import ContinueReading from './components/ContinueReading';", "import ContinueReading from './components/ContinueReading';\nimport RecentFiles from './components/RecentFiles';\nimport { addRecent, clearRecents, loadRecents, saveRecents, type RecentFile } from './lib/recents';\nimport { loadThemeChoice, resolveTheme, saveThemeChoice, type ThemeChoice } from './lib/theme-choice';\nimport { shareOrDownload } from './lib/share';");
rep("import { canShareFile, forgetDocument, saveCopy, shareFile } from './lib/file-actions';", "import { forgetDocument, saveCopy } from './lib/file-actions';");
rep("  const [theme, setTheme] = useState<'light' | 'dark'>(() => sessionGet<string>('pipreader.theme', 'light') === 'dark' ? 'dark' : 'light');\n",
"  // Light, Dark or System (follows the phone, live). The choice is kept on this device.\n  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => loadThemeChoice());\n  const [phoneDark, setPhoneDark] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches);\n  const theme = resolveTheme(themeChoice, phoneDark);\n  const chooseTheme = (choice: ThemeChoice) => { setThemeChoice(choice); saveThemeChoice(choice); };\n  useEffect(() => {\n    if (typeof matchMedia !== 'function') return;\n    const query = matchMedia('(prefers-color-scheme: dark)');\n    const follow = () => setPhoneDark(query.matches);\n    query.addEventListener('change', follow);\n    return () => query.removeEventListener('change', follow);\n  }, []);\n  const [recents, setRecents] = useState<RecentFile[]>(() => loadRecents());\n");
rep("    sessionSet('pipreader.theme', theme);\n", "");
rep("    if (activeId) setOpened((now) => ({ ...now, [activeId]: Date.now() }));\n  }, [activeId]);",
"    if (!activeId) return;\n    setOpened((now) => ({ ...now, [activeId]: Date.now() }));\n    const name = documents.find((doc) => doc.id === activeId)?.name;\n    if (name) setRecents((list) => { const next = addRecent(list, { id: activeId, name, openedAt: Date.now() }); saveRecents(next); return next; });\n  }, [activeId]); // eslint-disable-line react-hooks/exhaustive-deps");
rep("  async function share(file: File) {\n    if (await shareFile(file) === 'failed') setError('This device couldn’t share the file. Use Save a copy instead.');\n  }",
"  async function share(file: File) { await shareOrDownload(file, navigator, (copy) => saveCopy(copy)); }\n  function clearRecentList() { const next = clearRecents(); setRecents(next); saveRecents(next); }");
rep("onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}", "onClick={() => chooseTheme(theme === 'dark' ? 'light' : 'dark')}");
rep("{active.file && canShareFile(active.file) && <button", "{active.file && <button");
rep("theme={theme} onTheme={setTheme}", "themeChoice={themeChoice} onThemeChoice={chooseTheme}");
rep("          {documents.length ? <ContinueReading", "          <RecentFiles recents={recents} openable={new Set(restored ? documents.map((doc) => doc.id) : recents.map((r) => r.id))} onOpen={openDocument} onClear={clearRecentList} />\n          {documents.length ? <ContinueReading");
writeFileSync('src/App.tsx', s);

let p = readFileSync('src/components/SettingsPanel.tsx', 'utf8');
const r2 = (a, b) => { if (!p.includes(a)) throw new Error('missing: ' + a.slice(0, 60)); p = p.replace(a, () => b); };
r2("import '../settings.css';", "import type { ThemeChoice } from '../lib/theme-choice';\nimport '../settings.css';");
r2("settings, onChange, theme, onTheme, onClose }", "settings, onChange, themeChoice, onThemeChoice, onClose }");
r2("theme: 'light' | 'dark'; onTheme: (theme: 'light' | 'dark') => void; onClose", "themeChoice: ThemeChoice; onThemeChoice: (choice: ThemeChoice) => void; onClose");
const start = p.indexOf('          <Toggle id="set-dark"');
const end = p.indexOf('\n', start);
const block = [
  '          <div className="settings-row settings-choice">',
  '            <span className="settings-text"><strong id="set-themeChoice-label">Colour mode</strong><small>System follows your phone\'s light or dark setting.</small></span>',
  '            <span className="settings-tones" role="radiogroup" aria-labelledby="set-themeChoice-label">{(["light", "dark", "system"] as const).map((choice) => <button key={choice} type="button" role="radio" aria-checked={themeChoice === choice} className="settings-tone" onClick={() => onThemeChoice(choice)}><i aria-hidden="true" />{choice === "light" ? "Light" : choice === "dark" ? "Dark" : "System"}</button>)}</span>',
  '          </div>',
].join('\n');
p = p.slice(0, start) + block + p.slice(end);
writeFileSync('src/components/SettingsPanel.tsx', p);
