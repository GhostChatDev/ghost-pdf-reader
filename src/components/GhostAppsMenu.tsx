import { LayoutGrid } from 'lucide-react';
import { GHOST_APPS } from '../lib/ghost-apps';
import './ghost-apps.css';

// A small dropdown of links to the other Ghost apps. <details> gives open/close and keyboard support for free.
export default function GhostAppsMenu() {
  return <details className="ghost-apps">
    <summary className="icon-button" aria-label="Ghost apps" title="Ghost apps"><LayoutGrid size={22} /></summary>
    <ul className="ghost-apps-list">
      {GHOST_APPS.map((item) => <li key={item.name}>
        <a className="ghost-apps-link" href={item.href} target="_blank" rel="noopener noreferrer"><strong>{item.name}</strong><small>{item.hint}</small></a>
      </li>)}
    </ul>
  </details>;
}
