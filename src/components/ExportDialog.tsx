import { useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';

type Props = { document: ReaderDocument; page: number; initialNotes?: string; onClose: () => void };

export default function ExportDialog({ document, page, initialNotes = '', onClose }: Props) {
  const [notes, setNotes] = useState(initialNotes);
  const [downloaded, setDownloaded] = useState(false);
  const location = document.kind === 'pdf' ? `Page ${page} of ${document.pageCount}` : 'Extracted text';

  function downloadNotes() {
    const content = [`Notes for ${document.name}`, location, '', notes.trim(), '', 'Created with Ghost Reader. Your document was not uploaded.'].join('\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `${document.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80) || 'document'}-notes.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
      <button className="icon-button modal-close" onClick={onClose} aria-label="Close export dialog" autoFocus><X size={20} /></button>
      <span className="upload-icon"><FileText size={25} /></span>
      <h2 id="export-title">Save your notes</h2>
      <p className="export-source">{document.name} · {location}</p>
      <label className="notes-label" htmlFor="reader-notes">Notes to save as a text file</label>
      <textarea id="reader-notes" value={notes} onChange={(event) => { setNotes(event.target.value); setDownloaded(false); }} placeholder="Write a thought, summary or reminder…" maxLength={20000} autoFocus />
      <div className="export-meta"><span>{notes.length.toLocaleString()} / 20,000 characters</span><span>TXT format</span></div>
      {downloaded && <p className="download-success" role="status">Your notes download has started. No ad or waiting time required.</p>}
      <button className="button primary choose-files" onClick={downloadNotes} disabled={!notes.trim()}><Download size={18} />Download notes</button>
      <small className="export-foot">Downloads only happen when you press the button. Notes are not stored after you close this dialog.</small>
    </section>
  </div>;
}
