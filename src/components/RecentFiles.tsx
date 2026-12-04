import { FileText, Trash2 } from 'lucide-react';
import type { RecentFile } from '../lib/recents';
import { timeAgo } from '../lib/progress';

// "Recent files" on the home screen: newest first, kept on this device. A file that was removed from this device
// stays listed but can't be opened, and says so. Clear list empties it.
export default function RecentFiles({ recents, openable, onOpen, onClear }: {
  recents: readonly RecentFile[]; openable: ReadonlySet<string>; onOpen: (id: string) => void; onClear: () => void;
}) {
  return <section className="recent-files" aria-labelledby="recent-files-title">
    <header>
      <h2 id="recent-files-title">Recent files</h2>
      {recents.length > 0 && <button type="button" className="button quiet" onClick={onClear}><Trash2 size={16} />Clear list</button>}
    </header>
    {recents.length === 0
      ? <p role="status">No recent files yet. Files you open appear here, on this device only.</p>
      : <ul>{recents.map((file) => {
        const here = openable.has(file.id);
        return <li key={file.id}>
          <button type="button" className="recent-open" disabled={!here} onClick={() => onOpen(file.id)}>
            <FileText size={18} aria-hidden="true" />
            <span className="recent-name">{file.name}</span>
            <small>{here ? timeAgo(file.openedAt) : 'This file is no longer on this device'}</small>
          </button>
        </li>;
      })}</ul>}
  </section>;
}
