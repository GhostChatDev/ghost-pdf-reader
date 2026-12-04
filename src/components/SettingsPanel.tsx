import { BookOpen, Headphones, Layers3, Moon, PenLine, RotateCcw, X } from 'lucide-react';
import { DEFAULT_SETTINGS, PAGE_TONES, SETTING_GROUPS, type PageTone, type Settings } from '../lib/settings';
import type { ThemeChoice } from '../lib/theme-choice';
import { GHOST_CHAT_URL } from '../lib/ghost-apps';
import './ghost-apps.css';
import '../settings.css';

const ICONS = { Drawing: PenLine, 'Canvas and files': Layers3, Reading: BookOpen, Listening: Headphones } as const;
const TONE_NAMES: Record<PageTone, string> = { white: 'White', sepia: 'Sepia', night: 'Night' };

// A switch the size of the whole row (easy to hit with a thumb): the name, what it does, and on or off.
function Toggle({ id, label, hint, on, onFlip }: { id: string; label: string; hint: string; on: boolean; onFlip: () => void }) {
  return <button type="button" role="switch" aria-checked={on} className="settings-row" onClick={onFlip} aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`}>
    <span className="settings-text"><strong id={`${id}-label`}>{label}</strong><small id={`${id}-hint`}>{hint}</small></span>
    <span className="settings-switch" aria-hidden="true"><i /></span>
  </button>;
}

// PipReader's Settings (lib/settings.ts has the list and the words). Every change is kept on this device at once.
export default function SettingsPanel({ settings, onChange, themeChoice, onThemeChoice, onClose }: {
  settings: Settings; onChange: (next: Settings) => void; themeChoice: ThemeChoice; onThemeChoice: (choice: ThemeChoice) => void; onClose: () => void;
}) {
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <header className="settings-head">
        <span><h2 id="settings-title">Settings</h2><small>Kept on this device. Turn anything on or off.</small></span>
        <button className="icon-button" onClick={onClose} aria-label="Close settings" autoFocus><X size={20} /></button>
      </header>
      <div className="settings-body">
        <section className="settings-group" aria-labelledby="settings-look">
          <h3 id="settings-look"><Moon size={17} />Appearance</h3>
          <div className="settings-row settings-choice">
            <span className="settings-text"><strong id="set-themeChoice-label">Colour mode</strong><small>System follows your phone's light or dark setting.</small></span>
            <span className="settings-tones" role="radiogroup" aria-labelledby="set-themeChoice-label">{(["light", "dark", "system"] as const).map((choice) => <button key={choice} type="button" role="radio" aria-checked={themeChoice === choice} className="settings-tone" onClick={() => onThemeChoice(choice)}><i aria-hidden="true" />{choice === "light" ? "Light" : choice === "dark" ? "Dark" : "System"}</button>)}</span>
          </div>
        </section>
        {SETTING_GROUPS.map((group) => {
          const Icon = ICONS[group.title as keyof typeof ICONS] ?? PenLine;
          const headingId = `settings-${group.title.toLowerCase().replace(/\W+/g, '-')}`;
          return <section key={group.title} className="settings-group" aria-labelledby={headingId}>
            <h3 id={headingId}><Icon size={17} />{group.title}</h3>
            {group.rows.map((row) => row.key === 'pageTone'
              ? <div key={row.key} className="settings-row settings-choice">
                  <span className="settings-text"><strong id="set-pageTone-label">{row.label}</strong><small>{row.hint}</small></span>
                  <span className="settings-tones" role="radiogroup" aria-labelledby="set-pageTone-label">{PAGE_TONES.map((tone) => <button key={tone} type="button" role="radio" aria-checked={settings.pageTone === tone} className={`settings-tone tone-${tone}`} onClick={() => set('pageTone', tone)}><i aria-hidden="true" />{TONE_NAMES[tone]}</button>)}</span>
                </div>
              : <Toggle key={row.key} id={`set-${row.key}`} label={row.label} hint={row.hint} on={Boolean(settings[row.key])} onFlip={() => set(row.key, !settings[row.key] as never)} />)}
          </section>;
        })}
        <section className="get-ghost-chat" aria-labelledby="get-ghost-chat-title">
          <h3 id="get-ghost-chat-title">Get Ghost Chat</h3>
          <p>Ghost Chat adds bigger questions across many files, pictures you can make and edit, and help with coding.</p>
          <a href={GHOST_CHAT_URL} target="_blank" rel="noopener noreferrer">Open Ghost Chat</a>
        </section>
      </div>
      <footer className="settings-foot">
        <button type="button" className="button quiet" onClick={() => onChange({ ...DEFAULT_SETTINGS })}><RotateCcw size={16} />Reset to defaults</button>
        <button type="button" className="button aqua" onClick={onClose}>Done</button>
      </footer>
    </section>
  </div>;
}
