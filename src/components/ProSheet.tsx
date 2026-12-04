import { PRO_FEATURES } from '../lib/pro-config';

// Explains Pro only. Buying comes later in the store apps, so there is no payment here.
export default function ProSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="pro-sheet-backdrop" onClick={onClose}>
      <section className="pro-sheet" role="dialog" aria-modal="true" aria-labelledby="pro-sheet-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="pro-sheet-title">Unlock Pro, $4.99 once</h2>
        <p>Your 7-day trial has ended. Reading PDFs, pictures and Markdown stays free. Pro adds:</p>
        <ul>{PRO_FEATURES.map((feature) => <li key={feature.id}>{feature.label}</li>)}</ul>
        <p className="pro-sheet-note">Buying Pro is coming soon in the PipReader store apps.</p>
        <button className="button primary" onClick={onClose} autoFocus>Got it</button>
      </section>
    </div>
  );
}
