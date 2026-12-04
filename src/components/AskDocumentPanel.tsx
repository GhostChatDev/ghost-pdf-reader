import { Fragment, useEffect, useRef, useState } from 'react';
import { Plus, SendHorizontal, X } from 'lucide-react';
import type { ReaderDocument } from '../lib/documents';
import { sessionGet, sessionSet } from '../lib/storage';
import { askGhostChat, askThroughGhostChat, dayKey, freeUsedUpToday, GET_GHOST_CHAT, GhostChatError, ghostChatHost, ghostChatMessage, shouldOfferGhostChat, walletAction, type AnswerMeta } from '../lib/ghostchat';
import { ACTIONS, citedPages, taskFor, type TaskId } from '../lib/ai-tasks';
import Mascot from './Mascot';
import './pip-chat.css';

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
const pagesOf = (sources: Chunk[]) => Array.from(new Set(sources.map((source) => source.page)));
const onePerPage = (sources: Chunk[]) => sources.filter((source, index, all) => all.findIndex((item) => item.page === source.page) === index);

// Ask Pip, as a chat (the owner's mockups, 30 Nov 2026): your questions and Pip's answers as bubbles, each answer with
// "Page N · Tap to view" chips that open that page, and a composer at the bottom with + for Pip's actions. The chat for
// a document is kept for this tab. On a phone it fills the screen; on a desktop it's a side panel.
export default function AskDocumentPanel({ document, selected, onClose, onPage, onAnswer }: Props) {
  const [question, setQuestion] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  // Inside Ghost Chat (ghostchat.tech/reader): AI goes through the Ghost Chat account and balance (lib/ghostchat.ts).
  const [host] = useState(() => ghostChatHost());
  const [help, setHelp] = useState<'sign-in' | 'add-funds' | null>(null);
  const [link, setLink] = useState<typeof GET_GHOST_CHAT | null>(null);
  const historyKey = `pipreader.history.${document.instanceId || document.id}`;
  // The OK to send excerpts holds for this document in this tab, like its chat (unticking takes it back).
  const consentKey = `pipreader.consent.${document.instanceId || document.id}`;
  const [consent, setConsent] = useState(() => sessionGet<boolean>(consentKey, false) === true);
  useEffect(() => { sessionSet(consentKey, consent); }, [consentKey, consent]);
  const [history, setHistory] = useState<HistoryEntry[]>(() => sessionGet<HistoryEntry[]>(historyKey, []));
  useEffect(() => { sessionSet(historyKey, history); }, [historyKey, history]);
  const [action, setAction] = useState<TaskId>('simple');
  const [actionsOpen, setActionsOpen] = useState(false);
  // Free (and how many free messages are left today, shared with Ghost Chat), a short free preview of a heavy task, or paid (lib/ghostchat.ts).
  const [meta, setMeta] = useState<AnswerMeta | null>(null);
  // Set when Ghost Chat reports no free messages left; no question is sent again that day (never paid credit from here).
  const usedUpKey = 'pipreader.free-used-up';
  useEffect(() => { if (shouldOfferGhostChat(meta)) sessionSet(usedUpKey, dayKey()); }, [meta]);
  const [language, setLanguage] = useState('Spanish');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const chunks = chunksFor(document);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.scrollTo?.({ top: list.current.scrollHeight }); }, [history.length, progress, error]);

  async function ask(mode: 'question' | 'summary' | 'explain' | 'action', pick: TaskId = action) {
    if (host && freeUsedUpToday(sessionGet<string | null>(usedUpKey, null))) {
      const told = ghostChatMessage('free_limit');
      setError(told.text); setHelp(null); setLink(told.link ?? null);
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setError(''); setHelp(null); setLink(null); setMeta(null); setProgress('Pip is reading the pages…');
    const chosen = taskFor(pick);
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
        onAnswer(result);
        setHistory((previous) => [{ prompt: mode === 'question' ? question : mode === 'action' ? `${chosen?.label ?? 'Action'}${chosen?.language ? ` (${language})` : ''}` : mode === 'summary' ? 'Summarize' : 'Explain selected text', answer: result, sources: used }, ...previous]);
        if (mode === 'question') setQuestion('');
      }
    } catch (reason) {
      if (!abort.signal.aborted && reason instanceof GhostChatError) {
        const told = ghostChatMessage(reason.code);
        if (reason.code === 'free_limit') sessionSet(usedUpKey, dayKey());
        setError(told.text); setHelp(walletAction(told)); setLink(told.link ?? null);
      } else setError(abort.signal.aborted ? 'Request cancelled. No answer was saved. A provider request already sent may still be billed.' : reason instanceof Error ? reason.message : 'The request failed.');
    } finally { if (controller.current === abort) { controller.current = null; setProgress(''); } }
  }
  const busy = Boolean(progress);
  const ready = consent && chunks.length > 0 && !busy;
  const run = (id: TaskId | 'summary') => {
    setActionsOpen(false);
    if (id === 'summary') return void ask('summary');
    setAction(id);
    void ask('action', id);
  };
  const conversation = [...history].reverse(); // stored newest first; read top to bottom

  return <div className="modal-backdrop pip-chat-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="pip-chat" role="dialog" aria-modal="true" aria-labelledby="ask-title">
      <header className="pip-chat-head">
        <div>
          <p className="pip-chat-brand">PIPReader</p>
          <h2 id="ask-title">Your AI reading buddy</h2>
          <p className="pip-chat-doc">{document.kind === 'pdf' ? 'PDF' : 'Document'}: <span>{document.name}</span></p>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close document AI" autoFocus><X size={20} /></button>
      </header>

      <div className="pip-chat-list" ref={list}>
        <div className="chat-row from-pip">
          <Mascot compact />
          <div className="chat-bubble from-pip">
            <strong>Pip</strong>
            <p>Hi! Ask me anything about this document. Every answer names its pages, so you can tap one and check it.</p>
            {host
              ? <p className="pip-chat-note">AI uses your Ghost Chat account: <b>20 free messages a day</b>, shared with Ghost Chat, for light questions (asking, explaining a passage simply or in your language, hard words). Study material and whole-document tasks are paid from your Ghost Chat balance (what the AI costs plus 20%); without credit they give a short free preview. Reading stays free.</p>
              : <p className="pip-chat-note">Ask AI works with a Ghost Chat account: open <b>ghostchat.tech/reader</b> and sign in. Reading here stays free, and your documents stay on this device.</p>}
            <details className="ai-help">
              <summary>What Pip’s AI can do</summary>
              <ul>
                <li><b>Ask a question</b> about the document. Each answer names the pages it came from.</li>
                <li><b>Explain selected text</b>: select a passage on the page and Pip explains it, <b>simply</b> or <b>in your language</b>, and lists the <b>hard words</b>.</li>
                <li><b>Summarize</b> the document, or <b>find key information</b> in it.</li>
                <li><b>Make study material</b>: flashcards, a quiz, a study guide or an outline.</li>
                <li><b>Translate</b> a passage into another language.</li>
                <li>Find <b>dates and deadlines</b> and <b>who must do what</b>, or <b>draft a reply</b> to a letter.</li>
              </ul>
              <h3>How to use it</h3>
              <ol>
                <li>{host ? 'You’re in Ghost Chat, so Ask AI is ready.' : 'Open ghostchat.tech/reader and sign in to Ghost Chat.'}</li>
                <li>Tick the box under the chat to let Pip send the parts of the document it needs.</li>
                <li>Type a question and send it, or tap <b>+</b> for an action.</li>
                <li>Tap a page under an answer to jump to that page and check it.</li>
              </ol>
            </details>
          </div>
        </div>

        {conversation.map((entry, index) => <Fragment key={index}>
          <div className="chat-row from-you"><div className="chat-bubble from-you"><strong>You</strong><p>{entry.prompt}</p></div></div>
          <div className="chat-row from-pip">
            <Mascot compact />
            <div className="chat-bubble from-pip">
              <strong>Pip</strong>
              <p className="ai-answer">{entry.answer}</p>
              <div className="citation-links" aria-label="Pages used for this answer">
                {citedPages(entry.answer, pagesOf(entry.sources)).map((pageNumber) => <button key={pageNumber} className="citation-chip" onClick={() => { onPage(pageNumber); onClose(); }}>Page {pageNumber} · Tap to view</button>)}
              </div>
              <details className="chat-sources">
                <summary>Check the source</summary>
                {onePerPage(entry.sources).map((source) => <div key={source.page} className="source-card"><b>Source · Page {source.page}</b><p>{source.text.slice(0, 300)}</p></div>)}
              </details>
              {index === conversation.length - 1 && host && meta && <p className="ai-billing" role="status">{meta.preview ? 'Free preview: a short sample. The full result uses your Ghost Chat balance.' : meta.billing === 'free' ? `Free answer · ${meta.freeLeft ?? 0} free message${meta.freeLeft === 1 ? '' : 's'} left today.` : 'Paid from your Ghost Chat balance.'}</p>}
              {index === conversation.length - 1 && host && shouldOfferGhostChat(meta) && <a className="button aqua" href={GET_GHOST_CHAT.href} target="_blank" rel="noopener noreferrer">{GET_GHOST_CHAT.label}</a>}
              {index === conversation.length - 1 && host && meta?.preview && <button type="button" className="button quiet" onClick={() => askGhostChat(host, 'add-funds')}>Open Ghost Chat Wallet</button>}
            </div>
          </div>
        </Fragment>)}

        {busy && <div className="chat-row from-pip"><Mascot compact excited /><div className="chat-bubble from-pip is-typing" role="status"><p>{progress}</p><button className="button quiet" onClick={() => controller.current?.abort()}>Cancel request</button></div></div>}
        {error && <div className="chat-row from-pip"><Mascot compact /><div className={`chat-bubble from-pip ${link ? 'is-notice' : 'is-error'}`} role={link ? 'status' : 'alert'}><p>{error}</p>{host && help && <button type="button" className="button aqua" onClick={() => askGhostChat(host, help)}>{help === 'sign-in' ? 'Sign in to Ghost Chat' : 'Open Ghost Chat Wallet'}</button>}{host && link && <a className="button aqua" href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>}</div></div>}
      </div>

      <footer className="pip-chat-composer">
        <label className="ai-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} />I agree to send document excerpts for AI processing.</label>
        {!chunks.length && <p role="status">No readable text. A scanned PDF needs OCR before AI can use it.</p>}
        {selected && <button type="button" className="chat-suggest" disabled={!ready} onClick={() => void ask('explain')}>Explain the selected text</button>}
        {actionsOpen && <div className="pip-chat-actions" role="menu" aria-label="Pip’s actions">
          {ACTIONS.some((a) => a.language) && <label className="pip-chat-language">Language <input value={language} maxLength={80} onChange={(event) => setLanguage(event.target.value)} /></label>}
          <button role="menuitem" disabled={!ready} onClick={() => run('summary')}>Summarize the document{host ? ' · uses credit' : ''}</button>
          {ACTIONS.map((a) => <button key={a.id} role="menuitem" disabled={!ready || (Boolean(a.language) && !language.trim())} onClick={() => run(a.id)}>{a.label}{host ? (a.light ? ' · free' : ' · uses credit') : ''}</button>)}
        </div>}
        <form className="pip-chat-form" onSubmit={(event) => { event.preventDefault(); if (ready && question.trim()) void ask('question'); }}>
          <button type="button" className="pip-chat-plus" aria-label="Actions" aria-expanded={actionsOpen} onClick={() => setActionsOpen(!actionsOpen)}><Plus size={20} /></button>
          <label className="visually-hidden" htmlFor="document-question">Ask your PDF anything</label>
          <textarea id="document-question" rows={1} value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={4000} disabled={busy} placeholder="Ask your PDF anything…"
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); if (ready && question.trim()) void ask('question'); } }} />
          <button className="pip-chat-send" aria-label="Send" disabled={!ready || !question.trim()}><SendHorizontal size={20} /></button>
        </form>
        <p className="pip-chat-foot">{host ? 'Answers come from Ghost Chat’s AI and name their pages.' : 'Ask AI works inside Ghost Chat (ghostchat.tech/reader).'} AI may miss context or make mistakes: check the page. Questions use up to six relevant excerpts. The chat is kept for this tab.</p>
      </footer>
    </section>
  </div>;
}
