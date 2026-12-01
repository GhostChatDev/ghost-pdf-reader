// Markdown files as pages (the owner, 30 Nov 2026: "put a choice each file or image or pdf. Md files. Put a button that
// open in pipreader"). A .md file opens as readable letter-size pages (headings, lists, code, tables, links, quotes),
// drawn in the browser like a picture is (image-pdf.ts), so zoom, drawing, layers and export work on it as on a PDF
// page. Each page keeps its text for search, read aloud and Ask Pip. Loaded only when a Markdown file is opened; the
// file never leaves the device.
export type Style = { bold?: boolean; italic?: boolean; code?: boolean; link?: boolean; muted?: boolean };
export type Span = Style & { text: string };
export type Block =
  | { kind: 'heading'; level: number; spans: Span[] }
  | { kind: 'paragraph'; spans: Span[] }
  | { kind: 'item'; depth: number; marker: string; spans: Span[] }
  | { kind: 'quote'; spans: Span[] }
  | { kind: 'code'; lines: string[] }
  | { kind: 'table'; rows: Span[][][] } // the first row is the header
  | { kind: 'rule' };

// `code`, **bold**, __bold__, *italic*, _italic_ (not inside snake_case), ![picture](…), [link](address), <address>, \escape
// No part looks past the next mark of its own kind (a [ or ], a ( or ), a * or _, a < or >), a backtick run is taken
// whole and code stops at 2,000 characters: a long run of marks with no end (in a file made to stall the reader) is read
// in one pass instead of freezing the page. An address may hold one pair of brackets, like a Wikipedia link's, and a
// link may hold a picture (a README's badges).
const INLINE = /(?<!`)(`+)(?!`)([\s\S]{0,1999}?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|\*(?=\S)([^*]*?\S)\*|\b_(?=\S)((?:[^_]|\B_\B)*?\S)_\b|!\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)|\[((?:[^[\]]|!\[[^[\]]*\])+)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\s*\)|<(https?:\/\/[^<>\s]+)>|\\([\\`*_{}[\]()#+\-.!|>~])/g;

export function parseInline(text: string, base: Style = {}): Span[] {
  const spans: Span[] = [];
  const add = (t: string, style: Style = base) => { if (t) spans.push({ ...style, text: t }); };
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    add(text.slice(last, m.index ?? 0));
    last = (m.index ?? 0) + m[0].length;
    if (m[1]) add(m[2], { ...base, code: true });
    else if (m[3] || m[4]) spans.push(...parseInline(m[3] || m[4], { ...base, bold: true }));
    else if (m[5] || m[6]) spans.push(...parseInline(m[5] || m[6], { ...base, italic: true }));
    else if (m[7] !== undefined) add(m[7] ? `Picture: ${m[7]}` : 'Picture', { ...base, italic: true });
    else if (m[8]) {
      spans.push(...parseInline(m[8], { ...base, link: true }));
      // A page can't be tapped through, so the address shows (not for a link to a place on the same page).
      if (!m[9].startsWith('#') && m[9] !== m[8]) add(` (${m[9]})`, { ...base, muted: true });
    } else if (m[10]) add(m[10], { ...base, link: true });
    else add(m[11]);
  }
  add(text.slice(last));
  return spans;
}

const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((cell) => parseInline(cell.trim()));
const TABLE_RULE = /^\s*(?:\|\s*)?:?-+:?\s*(?:\|\s*:?-+:?\s*)*(?:\|\s*)?$/; // each gap read once, so a long one can't stall

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) blocks.push({ kind: 'paragraph', spans: parseInline(para.join(' ')) }); para = []; };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = line.match(/^\s{0,3}(```|~~~)/);
    if (fence) {
      flush();
      const code: string[] = [];
      for (i += 1; i < lines.length && !lines[i].trimStart().startsWith(fence[1]); i += 1) code.push(lines[i]);
      blocks.push({ kind: 'code', lines: code });
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/); // closing #s are taken off after, in one pass
    if (heading) { flush(); blocks.push({ kind: 'heading', level: heading[1].length, spans: parseInline(heading[2].trimEnd().replace(/(^|\s)#+$/, '').trimEnd()) }); continue; }
    if (para.length && /^\s{0,3}(=+|-+)\s*$/.test(line)) { blocks.push({ kind: 'heading', level: line.trim()[0] === '=' ? 1 : 2, spans: parseInline(para.join(' ')) }); para = []; continue; }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); blocks.push({ kind: 'rule' }); continue; }
    if (line.includes('|') && TABLE_RULE.test(lines[i + 1] ?? '') && (lines[i + 1] ?? '').includes('-')) {
      flush();
      const rows = [cells(line)];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i += 1) rows.push(cells(lines[i]));
      i -= 1;
      blocks.push({ kind: 'table', rows });
      continue;
    }
    const item = line.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/);
    if (item) {
      flush();
      const task = item[3].match(/^\[([ xX])\]\s+(.*)$/);
      const marker = task ? (task[1] === ' ' ? '☐' : '☑') : /\d/.test(item[2]) ? item[2].replace(')', '.') : '•';
      blocks.push({ kind: 'item', depth: Math.min(4, Math.floor(item[1].length / 2)), marker, spans: parseInline(task ? task[2] : item[3]) });
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      flush();
      const quote: string[] = [];
      for (; i < lines.length && /^\s{0,3}>/.test(lines[i]); i += 1) quote.push(lines[i].replace(/^\s{0,3}>\s?/, '').trim());
      i -= 1;
      blocks.push({ kind: 'quote', spans: parseInline(quote.filter(Boolean).join(' ')) });
      continue;
    }
    const previous = blocks[blocks.length - 1];
    if (!para.length && previous?.kind === 'item' && /^\s+\S/.test(line)) { previous.spans.push({ text: ' ' }, ...parseInline(line.trim())); continue; }
    para.push(line.trim());
  }
  flush();
  return blocks;
}

// Letter size, in points. Drawn at 2x for sharp text.
export const PAGE = { width: 612, height: 792, margin: 54 } as const;
export const MAX_MD_PAGES = 200;
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const INK = '#1f2328', MUTED = '#59636e', LINK = '#0e6f69', LINE = '#d1d9e0', CODE_BG = '#f3f4f6', HEAD_BG = '#f6f8fa';
const HEADINGS: Record<number, [number, number]> = { 1: [22, 30], 2: [18, 25], 3: [15, 21] };

export type Measure = (text: string, font: string) => number;
export type Op =
  | { kind: 'text'; x: number; y: number; text: string; font: string; color: string; underline?: boolean }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string };
export type LaidPage = { ops: Op[]; text: string };
type Piece = { text: string; style: Style; font: string; w: number };

const fontOf = (size: number, s: Style) => `${s.italic ? 'italic ' : ''}${s.bold ? 700 : 400} ${s.code ? Number((size * 0.9).toFixed(2)) : size}px ${s.code ? MONO : SANS}`;

// A word wider than the line (a long address) is broken where it must be.
function breakWord(text: string, font: string, maxW: number, measure: Measure): { text: string; w: number }[] {
  const w = measure(text, font);
  if (w <= maxW) return [{ text, w }];
  const out: { text: string; w: number }[] = [];
  let part = '';
  for (const ch of Array.from(text)) {
    if (part && measure(part + ch, font) > maxW) { out.push({ text: part, w: measure(part, font) }); part = ch; } else part += ch;
  }
  if (part) out.push({ text: part, w: measure(part, font) });
  return out;
}

function wrap(spans: Span[], maxW: number, size: number, extra: Style, measure: Measure): Piece[][] {
  const lines: Piece[][] = [[]];
  let width = 0;
  const trim = (line: Piece[]) => { while (line.length && line[line.length - 1].text === ' ') line.pop(); };
  for (const span of spans) {
    const style: Style = { bold: span.bold || extra.bold, italic: span.italic || extra.italic, code: span.code, link: span.link, muted: span.muted };
    const font = fontOf(size, style);
    for (const part of span.text.split(/(\s+)/)) {
      if (!part) continue;
      const line = lines[lines.length - 1];
      if (/^\s+$/.test(part)) { if (line.length) { const w = measure(' ', font); line.push({ text: ' ', style, font, w }); width += w; } continue; }
      for (const piece of breakWord(part, font, maxW, measure)) {
        if (width + piece.w > maxW && lines[lines.length - 1].length) { trim(lines[lines.length - 1]); lines.push([]); width = 0; }
        lines[lines.length - 1].push({ ...piece, style, font });
        width += piece.w;
      }
    }
  }
  trim(lines[lines.length - 1]);
  return lines.filter((line) => line.length);
}

class PagesFull extends Error {}

export function layoutMarkdown(blocks: Block[], measure: Measure): LaidPage[] {
  const { width, height, margin } = PAGE;
  const right = width - margin;
  const pages: { ops: Op[]; text: string[] }[] = [];
  let page = { ops: [] as Op[], text: [] as string[] };
  let y = margin;
  const newPage = () => {
    if (pages.length === MAX_MD_PAGES) throw new PagesFull();
    page = { ops: [], text: [] };
    pages.push(page);
    y = margin;
  };
  const room = (h: number) => { if (y + h > height - margin && y > margin) newPage(); };
  const rect = (x: number, top: number, w: number, h: number, color: string) => page.ops.push({ kind: 'rect', x, y: top, w, h, color });
  const draw = (lines: Piece[][], x: number, lh: number, color = INK, bar = false) => {
    for (const line of lines) {
      room(lh);
      if (bar) rect(margin + 2, y, 3, lh, LINE);
      let cx = x;
      for (const p of line) {
        if (p.text !== ' ' || p.style.link) { // a link's spaces too, so its underline runs on
          if (p.style.code) rect(cx, y + 1, p.w, lh - 2, CODE_BG);
          page.ops.push({ kind: 'text', x: cx, y: y + lh * 0.72, text: p.text, font: p.font, color: p.style.link ? LINK : p.style.muted ? MUTED : color, ...(p.style.link ? { underline: true } : {}) });
        }
        cx += p.w;
      }
      page.text.push(line.map((p) => p.text).join(''));
      y += lh;
    }
  };
  newPage();
  try {
    for (const block of blocks) {
      if (block.kind === 'heading') {
        const [size, lh] = HEADINGS[block.level] ?? [12.5, 18];
        if (y > margin) y += block.level <= 2 ? 12 : 8;
        room(lh * 2 + 8);
        draw(wrap(block.spans, right - margin, size, { bold: true }, measure), margin, lh);
        if (block.level <= 2 && y + 3 <= height - margin) { rect(margin, y + 2, right - margin, 0.75, LINE); y += 6; }
        y += 4;
      } else if (block.kind === 'paragraph') {
        draw(wrap(block.spans, right - margin, 11, {}, measure), margin, 16);
        y += 8;
      } else if (block.kind === 'item') {
        const indent = margin + 22 + block.depth * 18;
        room(16);
        const font = fontOf(11, {});
        const numbered = /\d/.test(block.marker);
        page.ops.push({ kind: 'text', x: Math.max(margin, numbered ? indent - 6 - measure(block.marker, font) : indent - 14), y: y + 16 * 0.72, text: block.marker, font, color: numbered ? INK : MUTED });
        draw(wrap(block.spans, right - indent, 11, {}, measure), indent, 16);
        y += 4;
      } else if (block.kind === 'quote') {
        y += 2;
        draw(wrap(block.spans, right - margin - 14, 11, {}, measure), margin + 14, 16, MUTED, true);
        y += 10;
      } else if (block.kind === 'code') {
        const font = `400 9.5px ${MONO}`;
        room(19.5);
        rect(margin, y, right - margin, 6, CODE_BG);
        y += 6;
        for (const line of block.lines.length ? block.lines : ['']) {
          const parts = line ? breakWord(line, font, right - margin - 20, measure) : [{ text: '', w: 0 }];
          for (const part of parts) {
            room(13.5);
            rect(margin, y, right - margin, 13.5, CODE_BG);
            if (part.text.trim()) page.ops.push({ kind: 'text', x: margin + 10, y: y + 13.5 * 0.72, text: part.text, font, color: INK });
            page.text.push(part.text);
            y += 13.5;
          }
        }
        if (y + 6 <= height - margin) rect(margin, y, right - margin, 6, CODE_BG);
        y += 16;
      } else if (block.kind === 'table') {
        const cols = Math.max(...block.rows.map((row) => row.length));
        const colW = (right - margin) / cols;
        block.rows.forEach((row, r) => {
          const cellLines = Array.from({ length: cols }, (_, c) => wrap(row[c] ?? [], colW - 10, 10, r === 0 ? { bold: true } : {}, measure).slice(0, 45));
          const rowH = Math.max(1, ...cellLines.map((l) => l.length)) * 14 + 10;
          room(rowH);
          const top = y;
          if (r === 0) rect(margin, top, right - margin, rowH, HEAD_BG);
          rect(margin, top, right - margin, 0.75, LINE);
          for (let c = 0; c <= cols; c += 1) rect(Math.min(margin + c * colW, right - 0.75), top, 0.75, rowH, LINE);
          cellLines.forEach((lines, c) => {
            y = top + 5;
            draw(lines, margin + c * colW + 5, 14);
            page.text.pop(); // the row's text goes in once, below
            for (let k = 1; k < lines.length; k += 1) page.text.pop();
          });
          page.text.push(cellLines.map((lines) => lines.map((l) => l.map((p) => p.text).join('')).join(' ')).join(' | '));
          y = top + rowH;
          rect(margin, y - 0.75, right - margin, 0.75, LINE);
        });
        y += 10;
      } else {
        y += 6;
        room(10);
        rect(margin, y, right - margin, 1, LINE);
        y += 12;
      }
    }
  } catch (err) {
    if (!(err instanceof PagesFull)) throw err;
    const note = `This file is longer than ${MAX_MD_PAGES} pages: the rest isn’t shown here. Save a copy to read it all.`;
    page.ops.push({ kind: 'text', x: margin, y: height - margin + 20, text: note, font: `italic 400 10px ${SANS}`, color: MUTED });
    page.text.push(note);
  }
  // A line that reads just "Page 9" would pass for the "Page N" line that starts each page of the document's text
  // (documents.ts), and read aloud, search and Ask Pip would lose count of the pages. A space in front keeps it apart.
  return pages.map((p) => ({ ops: p.ops, text: p.text.join('\n').replace(/^(?=Page \d+$)/gm, ' ') }));
}

// The .md file as a PDF of its pages, with each page's text.
export async function markdownFileToPdf(file: File): Promise<{ pdf: Uint8Array; pageTexts: string[] }> {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = PAGE.width * scale;
  canvas.height = PAGE.height * scale;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t draw pages.');
  const measure: Measure = (text, font) => { context.font = font; return context.measureText(text).width; };
  const laid = layoutMarkdown(parseMarkdown(await file.text()), measure);
  const pages = [];
  for (const page of laid) {
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, PAGE.width, PAGE.height);
    for (const op of page.ops) {
      context.fillStyle = op.color;
      if (op.kind === 'rect') { context.fillRect(op.x, op.y, op.w, op.h); continue; }
      context.font = op.font;
      context.fillText(op.text, op.x, op.y);
      if (op.underline) context.fillRect(op.x, op.y + 1.5, context.measureText(op.text).width, 0.75);
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new Error(`“${file.name}” couldn’t be drawn as pages.`);
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: PAGE.width, height: PAGE.height, pixels: [canvas.width, canvas.height] as [number, number] });
  }
  const { jpegPagesToPdf } = await import('./image-pdf'); // already loaded with the app
  return { pdf: jpegPagesToPdf(pages), pageTexts: laid.map((page) => page.text) };
}
