import { useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';

type Props = { document: ReaderDocument; page: number; initialNotes?: string; onClose: () => void };
type Format = 'txt' | 'pdf';

import { makePdf, safeName } from '../lib/export';

export default function ExportDialog({ document, page, initialNotes = '', onClose }: Props) {
  const [notes, setNotes] = useState(initialNotes);
  const [format, setFormat] = useState<Format>('txt');
  const [downloaded, setDownloaded] = useState(false);
  const location = document.kind === 'pdf' ? `Page ${page} of ${document.pageCount}` : 'Extracted text';
  const title = `Notes for ${document.name}`;
  const content = [title, location, '', notes.trim(), '', 'Created with Ghost Reader. AI answers may contain mistakes.'].join('\n');
  function download() {
    const blob = format === 'pdf' ? makePdf(title, content.slice(title.length + 1)) : new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `${safeName(document.name)}-notes.${format}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
      <button className="icon-button modal-close" onClick={onClose} aria-label="Close export dialog" autoFocus><X size={20} /></button>
      <span className="upload-icon"><FileText size={25} /></span>
      <h2 id="export-title">Preview and save notes</h2>
      <p className="export-source">{document.name} · {location}</p>
      <label className="notes-label" htmlFor="reader-notes">Notes or an AI summary to export</label>
      <textarea id="reader-notes" value={notes} onChange={(event) => { setNotes(event.target.value); setDownloaded(false); }} placeholder="Write a thought, summary or reminder…" maxLength={20000} />
      <div className="export-meta"><span>{notes.length.toLocaleString()} / 20,000 characters</span><span>One download per press</span></div>
      <fieldset><legend>File format</legend><label><input type="radio" checked={format === 'txt'} onChange={() => { setFormat('txt'); setDownloaded(false); }} />TXT (full text)</label><label><input type="radio" checked={format === 'pdf'} onChange={() => { setFormat('pdf'); setDownloaded(false); }} />PDF (first page)</label></fieldset>
      <h3>Download preview</h3><pre className="export-preview">{content.slice(0, 900)}{content.length > 900 ? '\n…' : ''}</pre>
      {format === 'pdf' && <p role="status">PDF exports up to 54 lines on one page. Characters outside basic Latin are replaced with ?. Use TXT for complete Unicode notes.</p>}
      {downloaded && <p className="download-success" role="status">Your {format.toUpperCase()} download has started. No ad or waiting time required.</p>}
      <button className="button primary choose-files" onClick={download} disabled={!notes.trim()}><Download size={18} />Download {format.toUpperCase()}</button>
      <small className="export-foot">Downloads only happen when you press the button. Notes are not stored after you close this dialog.</small>
    </section>
  </div>;
}
