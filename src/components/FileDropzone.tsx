import { useRef, useState } from 'react';
import { FilePlus2, ShieldCheck } from 'lucide-react';

export function FileDropzone({ compact = false, busy = false, onFiles }: { compact?: boolean; busy?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const accept = '.pdf,.txt,.docx,.csv,.xlsx';
  const drop = (event: React.DragEvent) => {
    event.preventDefault(); setDragging(false);
    if (!busy) onFiles(Array.from(event.dataTransfer.files));
  };
  return <section className={`dropzone ${compact ? 'compact' : ''} ${dragging ? 'dragging' : ''}`}
    onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop}>
    <input ref={input} className="sr-only" type="file" multiple accept={accept} aria-label="Choose documents" onChange={(e) => { onFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
    <div className="file-orbit"><FilePlus2 size={24} strokeWidth={1.5} /></div>
    <h2>{compact ? 'Add a document' : 'A quieter place to read.'}</h2>
    <p>{compact ? 'Drop files here, or browse your device.' : 'Your documents, without the noise. Open a file and make yourself at home.'}</p>
    <button className="primary-button" disabled={busy} onClick={() => input.current?.click()}><FilePlus2 size={18} />{busy ? 'Opening…' : 'Choose a file'}</button>
    <span className="formats">PDF, TXT, DOCX, CSV or XLSX</span>
    {!compact && <span className="privacy-note"><ShieldCheck size={15} />Nothing leaves your device.</span>}
  </section>;
}
