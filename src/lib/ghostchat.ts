// PipReader inside Ghost Chat (ghostchat.tech/reader). Reading is free with no account; Ask AI needs a Ghost Chat
// account and is paid from its balance. Ghost Chat shows PipReader in a frame; PipReader never sees the Ghost Chat
// sign-in. It sends each question to the Ghost Chat page by message, and the page answers with the answer or a plain
// error code. Opened on its own (GitHub Pages), PipReader has no Ghost Chat and AI points people there.
type Chunk = { page: number; text: string };

// The Ghost Chat page that holds this frame (its own site and local tests), or null when PipReader runs on its own.
const HOSTS = [/^https:\/\/(www\.)?ghostchat\.tech$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
export function ghostChatHost(): string | null {
  if (typeof window === 'undefined' || window.parent === window) return null;
  const list = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  let origin = list && list.length ? list[0] : '';
  if (!origin && document.referrer) {
    try { origin = new URL(document.referrer).origin; } catch { origin = ''; }
  }
  return HOSTS.some((host) => host.test(origin)) ? origin : null;
}

// A plain field (not `constructor(readonly code)`), so Node can load this file in the tests.
export class GhostChatError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}

// One question through Ghost Chat. Only Ghost Chat's own answer to this question's id counts. Cancel (or closing the
// panel) stops waiting and tells the Ghost Chat page to stop that question's request, which Ghost Chat then refunds.
// What Ghost Chat says about an answer: free (and how many free questions are left today, and whether it was a short
// free preview of a heavy task) or paid from the balance.
export type AnswerMeta = { billing?: string; freeLeft?: number; preview?: boolean };
export function askThroughGhostChat(host: string, question: string, chunks: Chunk[], signal: AbortSignal, task: string = 'ask', onMeta?: (meta: AnswerMeta) => void): Promise<string> {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== host || event.source !== window.parent) return;
      const data = event.data as { type?: string; id?: string; ok?: boolean; answer?: unknown; error?: string; billing?: unknown; freeLeft?: unknown; preview?: unknown } | null;
      if (data?.type !== 'pipreader:answer' || data.id !== id) return;
      done(() => {
        if (!(data.ok && typeof data.answer === 'string')) return reject(new GhostChatError(data.error || 'failed'));
        // Free only: an answer Ghost Chat billed as paid is never shown from PipReader.
        if (data.billing === 'paid') return reject(new GhostChatError('free_limit'));
        onMeta?.({ ...(typeof data.billing === 'string' ? { billing: data.billing } : {}), ...(typeof data.freeLeft === 'number' ? { freeLeft: data.freeLeft } : {}), ...(data.preview === true ? { preview: true } : {}) });
        resolve(data.answer);
      });
    };
    const onAbort = () => done(() => {
      window.parent.postMessage({ type: 'pipreader:cancel', id }, host);
      reject(new DOMException('Aborted', 'AbortError'));
    });
    const timer = setTimeout(() => done(() => reject(new GhostChatError('timeout'))), 120_000);
    function done(finish: () => void) {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      signal.removeEventListener('abort', onAbort);
      finish();
    }
    window.addEventListener('message', onMessage);
    signal.addEventListener('abort', onAbort, { once: true });
    window.parent.postMessage({ type: 'pipreader:ask', id, task, question: question.slice(0, 4000), chunks }, host);
  });
}

// Ask the Ghost Chat page to open its sign-in, or its Wallet.
export function askGhostChat(host: string, kind: 'sign-in' | 'add-funds'): void {
  window.parent.postMessage({ type: `pipreader:${kind}` }, host);
}

// When the free messages run out: a plain link to Ghost Chat, not an error. Only a link: PipReader never spends credit.
export const GET_GHOST_CHAT = { label: 'Get Ghost Chat for more', href: 'https://ghostchat.tech' } as const;

// True only when Ghost Chat itself says 0 free messages are left after a free answer. No number: no guess.
export function shouldOfferGhostChat(meta: AnswerMeta | null): boolean {
  return Boolean(meta && meta.billing === 'free' && meta.freeLeft === 0);
}

// A day marker, not a counter: once Ghost Chat says the free messages are used up, PipReader sends no more questions
// that day, so it never pushes a question into paid credit. Ghost Chat stays the only one that knows the real number.
export function dayKey(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
export function freeUsedUpToday(marker: unknown, now: Date = new Date()): boolean {
  return typeof marker === 'string' && marker === dayKey(now);
}

// Which Ghost Chat button (sign in / wallet) to show. None when the plain link is offered instead: used-up free messages
// never push people toward paid credit.
export function walletAction(told: { action?: 'sign-in' | 'add-funds'; link?: unknown }): 'sign-in' | 'add-funds' | null {
  return told.link ? null : told.action ?? null;
}

// What to tell the person for each of Ghost Chat's error codes, and which button helps.
export function ghostChatMessage(code: string): { text: string; action?: 'sign-in' | 'add-funds'; link?: typeof GET_GHOST_CHAT } {
  if (code === 'sign_in') return { text: 'Sign in to Ghost Chat to use AI. Reading stays free.', action: 'sign-in' };
  if (code === 'free_limit') return { text: 'Today’s 20 free messages are used (they’re shared with Ghost Chat). Come back tomorrow, or get Ghost Chat for more.', action: 'add-funds', link: GET_GHOST_CHAT };
  if (code === 'deposit_required' || code === 'insufficient_balance' || code === 'balance_low') return { text: 'Add funds to your Ghost Chat balance to ask. An answer usually costs a few cents.', action: 'add-funds' };
  if (code.startsWith('spend_limit')) return { text: 'Your Ghost Chat spend limit was reached. You can change it in Ghost Chat’s Wallet.', action: 'add-funds' };
  if (code === 'rate_limited') return { text: 'Too many questions at once. Try again in a minute.' };
  if (code === 'bad_request') return { text: 'That question or passage is too long. Ask something shorter.' };
  if (code === 'timeout') return { text: 'Ghost Chat took too long to answer. Try again.' };
  return { text: 'The AI request failed. Try again.' };
}

// Ghost Chat's "Open in PipReader" button (the owner, 30 Nov 2026: "make them connect make them 1"): the Ghost Chat page
// hands over the file itself, by message (its bytes, never a link), with its name and type. Taken only from that page
// (the frame's parent, on Ghost Chat's own site); anything else is ignored. Size and type are checked like any file
// chosen here (importFiles), so a file too big or of an unknown type gets the same plain message.
export function fileFromGhostChat(event: { origin: string; source: unknown; data: unknown }, host: string | null, parent: unknown): File | null {
  if (!host || event.origin !== host || event.source !== parent) return null;
  const data = event.data as { type?: unknown; name?: unknown; mime?: unknown; bytes?: unknown } | null;
  if (data?.type !== 'ghostchat:open-file' || !(data.bytes instanceof ArrayBuffer) || !data.bytes.byteLength || typeof data.name !== 'string') return null;
  let name = data.name.replace(/[\\/\u0000-\u001f\u007f]/g, ' ').trim();
  if (name.length > 200) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : '';
    name = name.slice(0, 200 - ext.length) + ext;
  }
  if (!name) return null;
  return new File([data.bytes], name, { type: typeof data.mime === 'string' ? data.mime.slice(0, 100) : '' });
}

// Tell the Ghost Chat page that PipReader is listening, so it can send the file (and knows the frame loaded).
export function sayReady(host: string): void {
  window.parent.postMessage({ type: 'pipreader:ready' }, host);
}
