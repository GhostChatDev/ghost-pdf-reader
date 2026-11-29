import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';
import { sessionGet, sessionSet } from '../lib/storage';
import { askGhostChat, askThroughGhostChat, GhostChatError, ghostChatHost, ghostChatMessage } from '../lib/ghostchat';

type Chunk = { page: number; text: string };
type HistoryEntry = { prompt: string; answer: string; sources: Chunk[] };
type Props = { document: ReaderDocument; selected: string; onClose: () => void; onPage: (page: number) => void; onAnswer: (answer: string) => void };

function chunksFor(document: ReaderDocument): Chunk[] {
  const sections = document.kind === 'pdf'
    ? document.text.split(/(?:^|\n)Page \d+\n/).slice(1)
    : [document.text];
  return sections.flatMap((text, index) => {
    const chunks: Chunk[] = [];
    for (let offset = 0; offset < text.length; offset += 5500) {
      const part = text.slice(offset, offset + 5500).trim();
      if (part) chunks.push({ page: index + 1, text: part });
    }
    return chunks;
  });
}

export default function AskDocumentPanel({ document, selected, onClose, onPage, onAnswer }: Props) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [sources, setSources] = useState<Chunk[]>([]);
  const [consent, setConsent] = useState(false);
  // Inside Ghost Chat (ghostchat.tech/reader): AI goes through the Ghost Chat account and balance (lib/ghostchat.ts).
  const [host] = useState(() => ghostChatHost());
  const [help, setHelp] = useState<'sign-in' | 'add-funds' | null>(null);
  const historyKey = `pipreader.history.${document.instanceId || document.id}`;
  const [history, setHistory] = useState<HistoryEntry[]>(() => sessionGet<HistoryEntry[]>(historyKey, []));
  useEffect(() => { sessionSet(historyKey, history); }, [historyKey, history]);
  const [action, setAction] = useState('Find names, dates, definitions, decisions, and action items.');
  const [language, setLanguage] = useState('Spanish');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const chunks = chunksFor(document);

  async function ask(mode: 'question' | 'summary' | 'explain' | 'action') {
    const abort = new AbortController();
    controller.current = abort;
    setError(''); setHelp(null); setAnswer(''); setSources([]); setProgress('Preparing excerpts…');
    async function request(prompt: string, excerpts: Chunk[]) {
      if (host) return askThroughGhostChat(host, prompt, excerpts, abort.signal);
      const response = await fetch('/api/ask-document', { method: 'POST', signal: abort.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: prompt, chunks: excerpts }) });
      const type = response.headers.get('content-type') || '';
      if (!type.includes('application/json')) throw new Error('AI works inside Ghost Chat: open ghostchat.tech/reader and sign in. Reading here stays free, and your document stays on this device.');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'The AI request failed. Try again later.');
      if (typeof data.answer !== 'string') throw new Error('The AI service returned no answer.');
      return data.answer as string;
    }
    try {
      let used = chunks;
      let result: string;
      if (mode === 'summary') {
        if (chunks.length > 32) throw new Error('This document needs more than 32 excerpts. Ask a specific question or explain a selected passage instead.');
        const summaries: Chunk[] = [];
        for (let start = 0; start < chunks.length; start += 6) {
          setProgress(`Summarizing excerpts ${start + 1}–${Math.min(start + 6, chunks.length)} of ${chunks.length}…`);
          const batch = chunks.slice(start, start + 6);
          summaries.push({ page: batch[0].page, text: await request('Summarize these excerpts faithfully. Keep original page citations and note any missing context.', batch) });
        }
        result = summaries.length === 1 ? summaries[0].text : await request('Combine these partial summaries into one concise summary. Preserve original page citations, not the excerpt numbering. Do not invent missing details.', summaries);
      } else {
        const prompt = mode === 'action' ? action.replace('{language}', language) : question;
        const terms = prompt.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
        const selectedSource = selected && chunks.find((chunk) => chunk.text.includes(selected));
        used = (mode === 'explain' || (mode === 'action' && selectedSource)) && selectedSource
          ? [{ page: selectedSource.page, text: selected.slice(0, 7000) }]
          : chunks.map((chunk, index) => ({ chunk, index, score: terms.reduce((total, term) => total + (chunk.text.toLowerCase().includes(term) ? 1 : 0), 0) }))
            .sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 6).map(({ chunk }) => chunk);
        if (mode === 'explain' && !selectedSource) throw new Error('The selection could not be matched to a source page. Select text from the document and try again.');
        result = await request(mode === 'explain' ? 'Explain this selected passage in plain language, citing its source page.' : prompt, used);
      }
      if (!abort.signal.aborted) {
        setAnswer(result); setSources(used); onAnswer(result);
        setHistory((previous) => [{ prompt: mode === 'question' ? question : mode === 'action' ? action.replace('{language}', language) : mode === 'summary' ? 'Summarize' : 'Explain selected text', answer: result, sources: used }, ...previous]);
      }
    } catch (reason) {
      if (!abort.signal.aborted && reason instanceof GhostChatError) {
        const told = ghostChatMessage(reason.code);
        setError(told.text); setHelp(told.action ?? null);
      } else setError(abort.signal.aborted ? 'Request cancelled. No answer was saved. A provider request already sent may still be billed.' : reason instanceof Error ? reason.message : 'The request failed.');
    } finally { if (controller.current === abort) { controller.current = null; setProgress(''); } }
  }
  const busy = Boolean(progress);
  return <div className="modal-backdrop"><section className="privacy-dialog ai-panel" role="dialog" aria-modal="true" aria-labelledby="ask-title">
    <button className="icon-button modal-close" onClick={onClose} aria-label="Close document AI" autoFocus><X size={20} /></button>
    <h2 id="ask-title">Ask this document</h2>
    <p>{document.name}</p>
    {host
      ? <p>AI uses your Ghost Chat account: the excerpts it needs go to Ghost Chat’s AI, and each answer is paid from your Ghost Chat balance (usually a few cents). Reading stays free. AI may miss context or make mistakes. Check the source before relying on an answer.</p>
      : <p>Optional AI sends excerpts to the server and its configured OpenRouter model, or open ghostchat.tech/reader to ask with a Ghost Chat account. It may miss context or make mistakes. Check the source before relying on an answer.</p>}
    {!host && <details className="ai-guide"><summary>AI and app installation guide</summary><h3>1. Configure AI</h3><ol><li>Create an account at <strong>openrouter.ai</strong> and add credits.</li><li>Set <code>OPENROUTER_API_KEY</code> (and optionally <code>OPENROUTER_MODEL</code>, default <code>openai/gpt-4o-mini</code>) as environment variables on your server, or in a <code>.env</code> file for local development. Never commit the key.</li><li>Run <code>npm start</code> for production or <code>npm run dev</code> for development. Both serve the <code>/api/ask-document</code> route.</li><li>The API key stays on the server; it is never sent to the browser. Only document excerpts are sent, and only after you tick the consent box. Public deployment still needs HTTPS and access controls.</li></ol><h3>2. Install the app</h3><ol><li>Serve the app over HTTPS or open it at <code>localhost</code>; installation is unavailable on an ordinary HTTP address.</li><li>On desktop or Android, choose the install option in the browser address bar or the in-app install prompt.</li><li>On iPhone or iPad, open the Share menu and choose <strong>Add to Home Screen</strong>.</li><li>After installation, open the app from its icon. Documents remain local to this tab; installation does not back them up or enable cloud storage.</li></ol></details>}
    <label className="ai-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} />I agree to send document excerpts for AI processing.</label>
    {!chunks.length && <p role="status">No readable text. A scanned PDF needs OCR before AI can use it.</p>}
    <form onSubmit={(event) => { event.preventDefault(); if (!busy && consent && question.trim() && chunks.length) void ask('question'); }}>
      <label htmlFor="document-question">Question</label>
      <textarea id="document-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={4000} disabled={busy} placeholder="What does the document say about…?" />
      <div className="ai-actions"><button className="button aqua" disabled={busy || !consent || !question.trim() || !chunks.length}>Ask question</button><button type="button" className="button quiet" disabled={busy || !consent || !chunks.length} onClick={() => void ask('summary')}>Summarize</button><button type="button" className="button quiet" disabled={busy || !consent || !selected || !chunks.length} onClick={() => void ask('explain')}>Explain selected text</button></div>
    </form>
    <label htmlFor="ai-action">More document actions</label>
    <select id="ai-action" value={action} onChange={(event) => setAction(event.target.value)} disabled={busy}>
      <option value="Find names, dates, definitions, decisions, and action items.">Find key information</option>
      <option value="Create flashcards using only the supplied text.">Create flashcards</option>
      <option value="Create quiz questions and answers using only the supplied text.">Create a quiz</option>
      <option value="Create a study guide using only the supplied text.">Create a study guide</option>
      <option value="Make an outline of the supplied text and extract headings.">Make an outline</option>
      <option value="Translate the supplied text into {language}.">Translate</option>
    </select>
    {action.includes('{language}') && <label>Target language <input value={language} maxLength={80} onChange={(event) => setLanguage(event.target.value)} /></label>}
    <p>Actions use the selected passage when it can be located, otherwise up to six excerpts; they may not cover the entire document.</p>
    <button type="button" className="button quiet" disabled={busy || !consent || !chunks.length || (action.includes('{language}') && !language.trim())} onClick={() => void ask('action')}>Run action</button>
    {history.length > 0 && <section aria-label="Chat history for this document"><h3>Chat history for this document</h3>{history.map((entry, index) => <details key={index}><summary>{entry.prompt}</summary><p className="ai-answer">{entry.answer}</p>{entry.sources.filter((source, i, all) => all.findIndex((item) => item.page === source.page) === i).map((source) => <button key={source.page} className="button quiet" onClick={() => { onPage(source.page); onClose(); }}>Open page {source.page}</button>)}</details>)}<p>History is kept in this tab's session storage; it clears when the tab closes.</p></section>}
    {busy && <div role="status"><p>{progress}</p><button className="button quiet" onClick={() => controller.current?.abort()}>Cancel request</button></div>}
    {error && <p role="alert">{error}</p>}
    {host && help && <button type="button" className="button aqua" onClick={() => askGhostChat(host, help)}>{help === 'sign-in' ? 'Sign in to Ghost Chat' : 'Open Ghost Chat Wallet'}</button>}
    {answer && <section aria-label="AI answer"><h3>Answer</h3><p className="ai-answer">{answer}</p><div className="citation-links" aria-label="Pages used for this answer">{Array.from(new Set(sources.map((source) => source.page))).map((pageNumber) => <button key={pageNumber} className="citation-chip" onClick={() => { onPage(pageNumber); onClose(); }}>Page {pageNumber} · Tap to view</button>)}</div><h3>Excerpts supplied — verify against the document</h3>{sources.filter((source, index, all) => all.findIndex((item) => item.page === source.page) === index).map((source) => <details key={source.page}><summary>Page {source.page}</summary><p>{source.text.slice(0, 400)}</p><button className="button quiet" onClick={() => { onPage(source.page); onClose(); }}>Open source</button></details>)}<p>You can edit and export this answer with Save notes after closing this panel.</p></section>}
    <p>{host ? 'Answers come from Ghost Chat’s AI and name their pages.' : 'No answer is simulated. AI requires server configuration or Ghost Chat.'} Questions use up to six relevant excerpts, not necessarily the whole document.</p>
  </section></div>;
}
