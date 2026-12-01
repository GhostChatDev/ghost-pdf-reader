// Markdown files as pages (the owner, 30 Nov 2026: "put a choice each file or image or pdf. Md files. Put a button that
// open in pipreader"). A .md file opens as readable pages (headings, lists, code, tables, links, quotes), drawn in the
// browser like a picture, so zoom, drawing and export work on it as on a PDF page; each page keeps its text for search,
// read aloud and Ask Pip. Nothing leaves the device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { parseMarkdown, parseInline, layoutMarkdown, PAGE, MAX_MD_PAGES } = await import('../src/lib/markdown-pages.ts');
const { jpegPagesToPdf } = await import('../src/lib/image-pdf.ts');

// A stand-in for the canvas: every character is half the font size wide (a mono font for code is the same).
const measure = (text, font) => Array.from(text).length * Number(font.match(/([\d.]+)px/)[1]) * 0.5;
const plain = (spans) => spans.map((s) => s.text).join('');

test('blocks: headings, paragraphs, lists, tasks, quotes, code, tables and rules', () => {
  const blocks = parseMarkdown([
    '# Lease notes', '', 'Rent is **due** on the', 'first day.', '', 'Section two', '-----------',
    '- Keys', '  - Spare key', '1. Pay rent', '2) Read the rules', '- [x] Signed', '- [ ] Copy kept',
    '> Ask the landlord', '> about pets.', '', '```js', '# not a heading', 'const rent = 900;', '```',
    '| Item | Cost |', '|:-----|-----:|', '| Rent | $900 |', '| Water | $30 |', '', '***', 'The end.',
  ].join('\n'));
  assert.deepEqual(blocks.map((b) => b.kind), ['heading', 'paragraph', 'heading', 'item', 'item', 'item', 'item', 'item', 'item', 'quote', 'code', 'table', 'rule', 'paragraph']);
  assert.equal(blocks[0].level, 1);
  assert.equal(plain(blocks[1].spans), 'Rent is due on the first day.', 'lines of a paragraph join');
  assert.deepEqual([blocks[2].level, plain(blocks[2].spans)], [2, 'Section two'], 'an underlined heading');
  assert.deepEqual(blocks.slice(3, 9).map((b) => [b.depth, b.marker, plain(b.spans)]), [
    [0, '•', 'Keys'], [1, '•', 'Spare key'], [0, '1.', 'Pay rent'], [0, '2.', 'Read the rules'], [0, '☑', 'Signed'], [0, '☐', 'Copy kept'],
  ]);
  assert.equal(plain(blocks[9].spans), 'Ask the landlord about pets.');
  assert.deepEqual(blocks[10].lines, ['# not a heading', 'const rent = 900;'], 'code is kept as written');
  assert.deepEqual(blocks[11].rows.map((row) => row.map(plain)), [['Item', 'Cost'], ['Rent', '$900'], ['Water', '$30']]);
});

test('inline: bold, italic, code, links (with where they go), pictures and escapes', () => {
  const spans = parseInline('A **bold _and italic_** word, `npm test`, [the docs](https://ghostchat.tech/docs), <https://x.com/a>, ![Floor plan](plan.png), \\*not italic\\*, [top](#top)');
  const find = (text) => spans.find((s) => s.text === text);
  assert.equal(find('bold ').bold, true);
  assert.deepEqual([find('and italic').bold, find('and italic').italic], [true, true]);
  assert.equal(find('npm test').code, true);
  assert.equal(find('the docs').link, true);
  assert.equal(find(' (https://ghostchat.tech/docs)').muted, true, 'a page can’t be tapped through, so the address shows');
  assert.equal(find('https://x.com/a').link, true);
  assert.equal(find('Picture: Floor plan').italic, true);
  assert.equal(find('top').link, true);
  assert.equal(spans.some((s) => s.text.includes('(#top)')), false, 'an in-page link shows no address');
  assert.match(plain(spans), /, \*not italic\*, /);
});

test('layout: text wraps inside the margins, long words break, and pages follow on', () => {
  const words = Array.from({ length: 900 }, (_, i) => `word${i}`).join(' ');
  const pages = layoutMarkdown(parseMarkdown(`# Title\n\n${words}\n\n${'x'.repeat(400)}`), measure);
  assert.ok(pages.length >= 3, `several pages (${pages.length})`);
  for (const page of pages) {
    for (const op of page.ops) {
      const right = op.kind === 'text' ? op.x + measure(op.text, op.font) : op.x + op.w;
      assert.ok(op.x >= PAGE.margin - 0.01 && right <= PAGE.width - PAGE.margin + 0.01, `inside the margins: ${JSON.stringify(op).slice(0, 80)}`);
      assert.ok(op.y >= PAGE.margin - 0.01 && op.y <= PAGE.height - PAGE.margin + 0.01, 'inside the page');
    }
  }
  const text = pages.map((p) => p.text).join('\n');
  assert.match(text, /^Title\nword0 word1 /, 'each page keeps its text, in order');
  assert.ok(text.includes('word899'));
  const title = pages[0].ops.find((op) => op.text === 'Title');
  const body = pages[0].ops.find((op) => op.text === 'word0');
  assert.match(title.font, /^700 22px/, 'a big, bold heading');
  assert.match(body.font, /^400 11px/);
});

test('layout: links underlined in the link colour, code on a grey band, a table with lines, a quote with its bar', () => {
  const [page] = layoutMarkdown(parseMarkdown('See [docs](https://a.b).\n\n```\nnpm test\n```\n\n> Quoted\n\n| A | B |\n|---|---|\n| 1 | 2 |'), measure);
  const link = page.ops.find((op) => op.text === 'docs');
  assert.equal(link.underline, true);
  assert.equal(link.color, '#0e6f69');
  const code = page.ops.find((op) => op.text === 'npm test');
  assert.match(code.font, /monospace/);
  assert.ok(page.ops.some((op) => op.kind === 'rect' && op.color === '#f3f4f6' && op.y <= code.y && op.y + op.h >= code.y), 'a grey band behind the code');
  const quote = page.ops.find((op) => op.text === 'Quoted');
  assert.ok(page.ops.some((op) => op.kind === 'rect' && op.w <= 3 && op.x < quote.x && op.y <= quote.y && op.y + op.h >= quote.y - 11), 'a bar beside the quote');
  const header = page.ops.find((op) => op.text === 'A');
  assert.match(header.font, /^700/, 'the header row is bold');
  assert.ok(page.ops.filter((op) => op.kind === 'rect' && op.color === '#d1d9e0').length >= 4, 'lines around the cells');
});

test('a very long file stops at a page limit and says so', () => {
  const pages = layoutMarkdown(parseMarkdown(Array.from({ length: 20000 }, (_, i) => `Line ${i}`).join('\n\n')), measure);
  assert.equal(pages.length, MAX_MD_PAGES);
  assert.match(pages.at(-1).text, /longer than 200 pages/);
});

test('pages become one PDF, each picture on a letter-size page', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = new TextDecoder('latin1').decode(jpegPagesToPdf([{ jpeg, width: 612, height: 792, pixels: [1224, 1584] }, { jpeg, width: 612, height: 792, pixels: [1224, 1584] }]));
  assert.match(pdf, /\/Count 2/);
  assert.equal((pdf.match(/\/MediaBox \[0 0 612 792\]/g) ?? []).length, 2);
  assert.equal((pdf.match(/\/Width 1224 \/Height 1584/g) ?? []).length, 2);
  const startxref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  const offsets = [...pdf.slice(startxref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  assert.equal(offsets.length, 8);
  offsets.forEach((offset, i) => assert.ok(pdf.slice(offset).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
});

test('a .md file opens as pages (loaded only when one is opened), and each page keeps its text', () => {
  const docs = readFileSync('src/lib/documents.ts', 'utf8');
  assert.match(docs, /const isMarkdown = extension === 'md' \|\| extension === 'markdown';/);
  assert.match(docs, /await import\('\.\/markdown-pages'\)/, 'on demand: not in the first download');
  assert.doesNotMatch(docs, /^import .*markdown-pages/m);
  assert.match(docs, /pageTexts\.map\(\(t, i\) => `Page \$\{i \+ 1\}\\n\$\{t\}\\n\\n`\)/, 'search and Ask Pip find the page');
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /pageText \|\| textOfPage\(active\.text, page\)/, 'read aloud reads a Markdown page too');
});

// Review of #57 (30 Nov 2026): two problems, each shown by a test that failed on the PR's first commits.
const { textOfPage, matchingPage } = await import('../src/lib/search.ts');
const { pagesOf } = await import('../src/lib/speech.ts');

test('a line "Page 9" inside a Markdown file does not break page numbers (read aloud, search, Ask Pip)', () => {
  const md = ['# Notes', '', 'Page 9', '', ...Array.from({ length: 80 }, (_, i) => `Paragraph ${i} about the lease.\n`), '', '```', 'Page 12', '```', 'LAST-PARAGRAPH'].join('\n');
  const laid = layoutMarkdown(parseMarkdown(md), measure);
  assert.ok(laid.length >= 2, 'the file needs two pages for this test');
  // Exactly how documents.ts builds a Markdown document's text.
  const text = laid.map((p, i) => `Page ${i + 1}\n${p.text}\n\n`).join('');
  const last = laid.length;
  assert.match(textOfPage(text, last), /LAST-PARAGRAPH/, 'read aloud on the last page reads that page');
  assert.equal(matchingPage(text, 'Paragraph 1 ', 0), 1, 'a search hit on page 1 jumps to page 1, not 9');
  assert.equal(matchingPage(text, 'LAST-PARAGRAPH', 0), last, 'and a hit on the last page jumps there, not to 12');
  assert.deepEqual(pagesOf(text).map((p) => p.page), laid.map((_, i) => i + 1), 'read aloud knows each page once');
  assert.match(textOfPage(text, 1), /Page 9/, 'the line is still there to read and to find');
});

test('a long run of "[a](" in one paragraph is read in under 2 seconds (no freeze)', () => {
  const start = Date.now();
  parseInline('[a]('.repeat(32000)); // 128 KB, far under the 25 MB file limit
  assert.ok(Date.now() - start < 2000, `took ${Date.now() - start} ms`);
});

test('no other run of Markdown marks with no end freezes the reader either', () => {
  const fill = (unit, size) => unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
  let runs = '';
  for (let n = 1; runs.length < 10000; n += 1) runs += `a${'`'.repeat(n)}`; // backtick runs, each a different length
  const files = {
    'link text with no end': fill('[a', 64000),
    'pictures': fill('![a](', 64000),
    'pictures in links with no end': fill('[![a]', 64000),
    'picture text with no end': fill('![', 64000),
    'web addresses with no end': fill('<http://a', 128000),
    'stars with no end': fill(' *a', 128000),
    'underscores with no end': fill(' _a', 128000),
    'backtick runs': runs,
    'one long backtick run': `${'`'.repeat(1200)}${'a'.repeat(1200)}`,
  };
  const lines = { // whole lines, read by the block reader
    'a heading with a long gap': `# a${' '.repeat(32000)}b`,
    'a table with a long gap under it': `a|b\n${' '.repeat(64000)}x`,
  };
  for (const [name, text] of [...Object.entries(files), ...Object.entries(lines)]) {
    const start = Date.now();
    if (name in lines) parseMarkdown(text); else parseInline(text);
    assert.ok(Date.now() - start < 2000, `${name} (${Math.round(text.length / 1000)} KB): took ${Date.now() - start} ms`);
  }
});

test('links still work after that: an address with brackets in it, a title, a picture', () => {
  const spans = parseInline('[Foo](https://en.wikipedia.org/wiki/Foo_(bar)) and [docs](https://a.b "The docs") ![Plan](plan(1).png).');
  assert.equal(plain(spans), 'Foo (https://en.wikipedia.org/wiki/Foo_(bar)) and docs (https://a.b) Picture: Plan.');
  assert.equal(spans.find((s) => s.text === ' (https://en.wikipedia.org/wiki/Foo_(bar))').muted, true, 'the whole address, brackets too');
  const badge = parseInline('[![npm version](https://img.shields.io/npm/v/x.svg)](https://www.npmjs.com/package/x)');
  assert.equal(plain(badge), 'Picture: npm version (https://www.npmjs.com/package/x)', 'a picture inside a link (a badge)');
  assert.equal(badge[0].link, true);
  const [heading] = parseMarkdown('## Rent and C# ##   ');
  assert.deepEqual([heading.level, plain(heading.spans)], [2, 'Rent and C#'], 'closing #s go, a # inside a word stays');
});
