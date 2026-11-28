import { useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';

type Props = { document: ReaderDocument; page: number; initialNotes?: string; onClose: () => void };
type Format = 'txt' | 'pdf';

function safeName(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80) || 'document';
}
function pdfText(value: string) {
  return value.replace(/[^\x20-\x7E\n]/g, '?').replace(/([\\()])/g, '\\$1');
}
function makePdf(title: string, body: string) {
  const lines = body.split('\n').flatMap((line) => {
    const words = line.split(' ');
    const rows: string[] = [];
    let row = '';
    for (const word of words) {
      if (`${row} ${word}`.trim().length > 88) { rows.push(row); row = word; }
      else row = `${row} ${word}`.trim();
    }
    rows.push(row);
    return rows;
  }).slice(0, 54);
  const stream = `BT /F1 16 Tf 50 790 Td (${pdfText(title)}) Tj /F1 10 Tf 0 -30 Td ${lines.map((line) => `(${pdfText(line)}) Tj 0 -13 Td`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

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
