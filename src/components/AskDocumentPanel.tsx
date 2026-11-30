import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';
import { sessionGet, sessionSet } from '../lib/storage';
import { askGhostChat, askThroughGhostChat, GhostChatError, ghostChatHost, ghostChatMessage, type AnswerMeta } from '../lib/ghostchat';
import { ACTIONS, taskFor, type TaskId } from '../lib/ai-tasks';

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
  const [action, setAction] = useState<TaskId>('simple');
  // Free (and how many free questions are left today), a short free preview of a heavy task, or paid (lib/ghostchat.ts).
  const [meta, setMeta] = useState<AnswerMeta | null>(null);
  const [language, setLanguage] = useState('Spanish');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const chunks = chunksFor(document);

  async function ask(mode: 'question' | 'summary' | 'explain' | 'action') {
    const abort = new AbortController();
    controller.current = abort;
    setError(''); setHelp(null); setAnswer(''); setSources([]); setMeta(null); setProgress('Preparing excerpts…');
    const chosen = taskFor(action);
    async function request(prompt: string, excerpts: Chunk[], task: TaskId) {
      if (host) return askThroughGhostChat(host, prompt, excerpts, abort.signal, task, setMeta);
      const response = await fetch('/api/ask-document', { method: 'POST', signal: abort.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task, question: prompt, chunks: excerpts }) });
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
          summaries.push({ page: batch[0].page, text: await request('Summarize these excerpts faithfully. Keep original page citations and note any missing context.', batch, 'summary') });
        }
        result = summaries.length === 1 ? summaries[0].text : await request('Combine these partial summaries into one concise summary. Preserve original page citations, not the excerpt numbering. Do not invent missing details.', summaries, 'summary');
      } else {
        const prompt = mode === 'action' && chosen ? chosen.prompt.replace('{language}', language) : question;
        const terms = prompt.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
        const selectedSource = selected && chunks.find((chunk) => chunk.text.includes(selected));
        used = (mode === 'explain' || (mode === 'action' && selectedSource)) && selectedSource
          ? [{ page: selectedSource.page, text: selected.slice(0, 7000) }]
          : chunks.map((chunk, index) => ({ chunk, index, score: terms.reduce((total, term) => total + (chunk.text.toLowerCase().includes(term) ? 1 : 0), 0) }))
            .sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 6).map(({ chunk }) => chunk);
        if (mode === 'explain' && !selectedSource) throw new Error('The selection could not be matched to a source page. Select text from the document and try again.');
        result = await request(mode === 'explain' ? 'Explain this selected passage in plain language, citing its source page.' : prompt, used, mode === 'explain' ? 'explain' : mode === 'action' && chosen ? chosen.id : 'ask');
      }
      if (!abort.signal.aborted) {
        setAnswer(result); setSources(used); onAnswer(result);
        setHistory((previous) => [{ prompt: mode === 'question' ? question : mode === 'action' ? `${chosen?.label ?? 'Action'}${chosen?.language ? ` (${language})` : ''}` : mode === 'summary' ? 'Summarize' : 'Explain selected text', answer: result, sources: used }, ...previous]);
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
      ? <p>AI uses your Ghost Chat account. You get <strong>10 free light questions a day</strong>: questions, explaining a passage simply or in your language, and hard words. Study material and whole-document tasks are paid from your Ghost Chat balance (what the AI costs plus 20%); without credit they give a short free preview. Reading stays free. AI may miss context or make mistakes. Check the source before relying on an answer.</p>
      : <p>Ask AI works with a Ghost Chat account: open <strong>ghostchat.tech/reader</strong> and sign in. Reading here stays free, and your documents stay on this device. AI may miss context or make mistakes. Check the source before relying on an answer.</p>}
    <section className="ai-help" aria-label="What Pip’s AI can do">
      <h3>What Pip’s AI can do</h3>
      <ul>
        <li><strong>Ask a question</strong> about the document. Each answer names the pages it came from.</li>
        <li><strong>Explain selected text</strong>: select a passage on the page and Pip explains it, <strong>simply</strong> or <strong>in your language</strong>, and lists the <strong>hard words</strong>.</li>
        <li><strong>Summarize</strong> the document, or <strong>find key information</strong> in it.</li>
        <li><strong>Make study material</strong>: flashcards, a quiz, a study guide or an outline.</li>
        <li><strong>Translate</strong> a passage into another language.</li>
        <li>Find <strong>dates and deadlines</strong> and <strong>who must do what</strong>, or <strong>draft a reply</strong> to a letter.</li>
      </ul>
      <h3>How to use it</h3>
      <ol>
        <li>{host ? 'You’re in Ghost Chat, so Ask AI is ready.' : 'Open ghostchat.tech/reader and sign in to Ghost Chat.'}</li>
        <li>Tick the box below to let Pip send the parts of the document it needs.</li>
        <li>Type a question and press <strong>Ask question</strong>, or pick an action under <strong>More document actions</strong>.</li>
        <li>Tap a page number in the answer to jump to that page and check it.</li>
      </ol>
    </section>
    <label className="ai-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} />I agree to send document excerpts for AI processing.</label>
    {!chunks.length && <p role="status">No readable text. A scanned PDF needs OCR before AI can use it.</p>}
    <form onSubmit={(event) => { event.preventDefault(); if (!busy && consent && question.trim() && chunks.length) void ask('question'); }}>
      <label htmlFor="document-question">Question</label>
      <textarea id="document-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={4000} disabled={busy} placeholder="What does the document say about…?" />
      <div className="ai-actions"><button className="button aqua" disabled={busy || !consent || !question.trim() || !chunks.length}>Ask question</button><button type="button" className="button quiet" disabled={busy || !consent || !chunks.length} onClick={() => void ask('summary')}>Summarize</button><button type="button" className="button quiet" disabled={busy || !consent || !selected || !chunks.length} onClick={() => void ask('explain')}>Explain selected text</button></div>
    </form>
    <label htmlFor="ai-action">More document actions</label>
    <select id="ai-action" value={action} onChange={(event) => setAction(event.target.value as TaskId)} disabled={busy}>
      {ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}{host ? (a.light ? ' · free' : ' · uses credit') : ''}</option>)}
    </select>
    {taskFor(action)?.language && <label>Language <input value={language} maxLength={80} onChange={(event) => setLanguage(event.target.value)} /></label>}
    <p>Actions use the selected passage when it can be located, otherwise up to six excerpts; they may not cover the entire document.</p>
    <button type="button" className="button quiet" disabled={busy || !consent || !chunks.length || (Boolean(taskFor(action)?.language) && !language.trim())} onClick={() => void ask('action')}>Run action</button>
    {history.length > 0 && <section aria-label="Chat history for this document"><h3>Chat history for this document</h3>{history.map((entry, index) => <details key={index}><summary>{entry.prompt}</summary><p className="ai-answer">{entry.answer}</p>{entry.sources.filter((source, i, all) => all.findIndex((item) => item.page === source.page) === i).map((source) => <button key={source.page} className="button quiet" onClick={() => { onPage(source.page); onClose(); }}>Open page {source.page}</button>)}</details>)}<p>History is kept in this tab's session storage; it clears when the tab closes.</p></section>}
    {busy && <div role="status"><p>{progress}</p><button className="button quiet" onClick={() => controller.current?.abort()}>Cancel request</button></div>}
    {error && <p role="alert">{error}</p>}
    {host && help && <button type="button" className="button aqua" onClick={() => askGhostChat(host, help)}>{help === 'sign-in' ? 'Sign in to Ghost Chat' : 'Open Ghost Chat Wallet'}</button>}
    {answer && meta && host && <p className="ai-billing" role="status">{meta.preview ? 'Free preview: a short sample. The full result uses your Ghost Chat balance.' : meta.billing === 'free' ? `Free answer · ${meta.freeLeft ?? 0} free question${meta.freeLeft === 1 ? '' : 's'} left today.` : 'Paid from your Ghost Chat balance.'}</p>}
    {answer && meta?.preview && host && <button type="button" className="button quiet" onClick={() => askGhostChat(host, 'add-funds')}>Open Ghost Chat Wallet</button>}
    {answer && <section aria-label="AI answer"><h3>Answer</h3><p className="ai-answer">{answer}</p><div className="citation-links" aria-label="Pages used for this answer">{Array.from(new Set(sources.map((source) => source.page))).map((pageNumber) => <button key={pageNumber} className="citation-chip" onClick={() => { onPage(pageNumber); onClose(); }}>Page {pageNumber} · Tap to view</button>)}</div><h3>Excerpts supplied — verify against the document</h3>{sources.filter((source, index, all) => all.findIndex((item) => item.page === source.page) === index).map((source) => <details key={source.page}><summary>Page {source.page}</summary><p>{source.text.slice(0, 400)}</p><button className="button quiet" onClick={() => { onPage(source.page); onClose(); }}>Open source</button></details>)}<p>You can edit and export this answer with Save notes after closing this panel.</p></section>}
    <p>{host ? 'Answers come from Ghost Chat’s AI and name their pages.' : 'Ask AI works inside Ghost Chat (ghostchat.tech/reader).'} Questions use up to six relevant excerpts, not necessarily the whole document.</p>
  </section></div>;
}
