import { useEffect, useRef, useState } from 'react';
import { BookOpen, LoaderCircle, Send, Square, X } from 'lucide-react';
import { askDocument } from '../lib/document-ai';
import type { AiMode, AiResult } from '../lib/document-ai';
import type { ReaderDocument } from '../lib/documents';

type Props = { document: ReaderDocument; selected: string; onClose: () => void; onPage: (page: number) => void; onAnswer: (text: string) => void };

export default function AskDocumentPanel({ document, selected, onClose, onPage, onAnswer }: Props) {
  const [mode, setMode] = useState<AiMode>('ask');
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<AiResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { if (selected) { setMode('explain'); setQuestion(''); } }, [selected]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const prompt = mode === 'summary' ? 'Summarize the document concisely with source page citations.'
      : mode === 'explain' ? `Explain this selected text clearly, using its surrounding document context:\n\n${selected}`
      : question.trim();
    if (!prompt || (mode === 'explain' && !selected)) return;
    controller.current?.abort();
    const nextController = new AbortController();
    controller.current = nextController;
    setLoading(true); setError(''); setResult(null);
    try {
      const next = await askDocument(document.text, prompt, mode, nextController.signal);
      setResult(next); onAnswer(next.answer);
    } catch (reason) {
      if ((reason as Error).name !== 'AbortError') setError(reason instanceof Error ? reason.message : 'The request could not be completed.');
    } finally { if (controller.current === nextController) setLoading(false); }
  }

  return <section className="ask-panel" aria-labelledby="ask-title">
    <div className="ask-heading"><span><BookOpen size={19} /><strong id="ask-title">Ask about this document</strong></span><button className="icon-button" onClick={onClose} aria-label="Close document questions"><X size={19} /></button></div>
    <p className="ask-privacy">Relevant text excerpts are sent securely to the configured OpenRouter model. Your whole file is never uploaded.</p>
    <div className="ai-modes" aria-label="Document assistance mode">
      <button className={mode === 'ask' ? 'active' : ''} onClick={() => { setMode('ask'); setResult(null); }}>Question</button>
      <button className={mode === 'summary' ? 'active' : ''} onClick={() => { setMode('summary'); setResult(null); }}>Summary</button>
      <button className={mode === 'explain' ? 'active' : ''} disabled={!selected} onClick={() => { setMode('explain'); setResult(null); }} title={selected ? 'Explain highlighted text' : 'Highlight a passage first'}>Explain selection</button>
    </div>
    <form onSubmit={submit}>
      {mode === 'ask' && <label className="question-label">Your question<textarea value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={4000} rows={3} placeholder="What does this document say about…?" disabled={loading} /></label>}
      {mode === 'explain' && <blockquote className="selected-source">{selected}</blockquote>}
      <div className="ask-actions"><button className="button primary" type="submit" disabled={loading || (mode === 'ask' && !question.trim())}>{loading ? <LoaderCircle className="loader" size={18} /> : <Send size={17} />}{loading ? 'Reading excerpts…' : mode === 'summary' ? 'Summarize document' : mode === 'explain' ? 'Explain selection' : 'Ask document'}</button>{loading && <button className="button quiet" type="button" onClick={() => { controller.current?.abort(); setLoading(false); }}><Square size={15} />Cancel</button>}</div>
    </form>
    {error && <p className="ai-error" role="alert">{error}</p>}
    {result && <article className="ai-answer" aria-live="polite"><h3>Answer</h3><p>{result.answer}</p><div className="answer-sources"><span>Excerpt sources:</span>{result.pages.map((pageNumber) => document.kind === 'pdf' ? <button key={pageNumber} onClick={() => onPage(pageNumber)}>Page {pageNumber}</button> : <span key={pageNumber}>Extracted text</span>)}</div>{result.truncated && <p>The answer reached its length limit. Ask a narrower question for more detail.</p>}</article>}
  </section>;
}
