// Blank books (the owner, 1 Dec 2026: "some pdf or books cant see the text inside. its blank with 300 pages.. must read
// all files inside"). pdf.js needs three folders of side files it can't find on its own:
//   cmaps          - Chinese, Japanese and Korean text in fonts that aren't inside the file
//   standard_fonts - Helvetica, Times... when the file doesn't carry them
//   wasm           - the JPEG 2000, JBIG2 and fax decoders that most scanned books use
// PipReader must copy them into the built site (and so into the iPhone, Mac and Android apps, which copy dist/) and tell
// pdf.js where they are (src/lib/pdf-setup.ts, loaded with the PDF engine, so the app's first load doesn't grow).
// The last two tests open real PDFs with exactly the options PipReader passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const documents = readFileSync('src/lib/documents.ts', 'utf8');
const filesModule = existsSync('src/lib/pdf-setup.ts') ? readFileSync('src/lib/pdf-setup.ts', 'utf8') : '';
const config = readFileSync('vite.config.ts', 'utf8');
const FOLDERS = ['cmaps', 'standard_fonts', 'wasm'];

test('every PDF opens with the side files: cMaps, standard fonts and the image decoders (wasm)', () => {
  const call = documents.match(/getDocument\(\{[^}]*\}\)/)?.[0] ?? '';
  assert.match(call, /\.\.\.sideFiles \}/, `getDocument gets the side-file options (documents.ts: ${call})`);
  assert.match(documents, /import\('\.\/pdf-setup'\)/, 'the options load with the PDF engine, not at startup');
  assert.match(documents, /sideFiles = setup\.pdfSetup\(pdfjs\)/, 'the engine fills in the options before the first getDocument');
  for (const option of ['cMapUrl', 'cMapPacked', 'standardFontDataUrl', 'wasmUrl']) assert.match(filesModule, new RegExp(`${option}:`), option);
  // Absolute: pdf.js fetches them from its worker (in assets/), where a relative path would point to the wrong folder.
  assert.match(filesModule, /new URL\(`pdfjs\/\$\{folder\}\/`, document\.baseURI\)/, 'the URLs are absolute, built from the page address');
});

test('the built site carries the three folders (dist/pdfjs), so the website and the apps have them', () => {
  for (const folder of FOLDERS) assert.match(config, new RegExp(`'${folder}'`), `vite.config.ts copies ${folder}`);
  assert.match(config, /node_modules\/pdfjs-dist\/\$\{folder\}/, 'copied from pdfjs-dist');
  assert.match(config, /dist\/pdfjs\/\$\{folder\}/, 'into dist/pdfjs/<folder>, where documents.ts looks');
});

// The options PipReader passes, with dist/pdfjs/<folder>/ pointed at node_modules/pdfjs-dist/<folder>/ (what the
// build copies there). On main PipReader passes none, so this is {}.
function appOptions() {
  const helper = filesModule.match(/export function pdfSideFiles\(\)[\s\S]*?\n}/)?.[0] ?? '';
  const options = {};
  for (const [, name, folder] of helper.matchAll(/(\w+Url): at\('(\w+)'\)/g)) {
    if (config.includes(`dist/pdfjs/\${folder}`) && FOLDERS.includes(folder)) options[name] = resolve('node_modules/pdfjs-dist', folder) + '/';
  }
  if (/cMapPacked: true/.test(helper)) options.cMapPacked = true;
  return options;
}

function pdfFile(objects) {
  let out = Buffer.from('%PDF-1.7\n', 'latin1');
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    const parts = typeof body === 'string' ? [body] : body;
    out = Buffer.concat([out, Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), ...parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p)), Buffer.from('\nendobj\n', 'latin1')]);
  });
  const xref = out.length;
  const tail = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.concat([out, Buffer.from(tail, 'latin1')]));
}
const pdfjs = () => import(pathToFileURL(resolve('node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
async function quietly(run) { const log = console.log; console.log = () => {}; try { return await run(); } finally { console.log = log; } }

test('a Japanese book has its text (search, read aloud and Ask Pip need it): 0 characters without the cMaps', async () => {
  const text = 'こんにちは世界';
  const hex = [...text].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('');
  const content = `BT /F1 28 Tf 50 750 Td <${hex}> Tj ET`;
  const data = pdfFile(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiMin-W3 /Encoding /UniJIS-UCS2-H /DescendantFonts [6 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiMin-W3 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /FontDescriptor 7 0 R /DW 1000 >>',
    '<< /Type /FontDescriptor /FontName /HeiseiMin-W3 /Flags 6 /FontBBox [-123 -257 1001 910] /ItalicAngle 0 /Ascent 723 /Descent -241 /CapHeight 709 /StemV 69 >>']);
  const found = await quietly(async () => {
    const doc = await (await pdfjs()).getDocument({ data, verbosity: 0, ...appOptions() }).promise;
    const items = (await (await doc.getPage(1)).getTextContent()).items;
    await doc.destroy();
    return items.map((i) => i.str).join('');
  });
  assert.equal(found, text, `the page's text, got ${found.length} characters`);
});

test('a scanned page stored as JPEG 2000 shows (0 dark pixels without the wasm decoder)', async () => {
  const { createCanvas } = createRequire(import.meta.url)('@napi-rs/canvas');
  const jp2 = readFileSync('tests/fixtures/scan.jp2'); // 240 x 160: black bars on white, like a scanned page of text
  const draw = 'q 240 0 0 160 0 0 cm /Im0 Do Q';
  const data = pdfFile(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 160] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
    [`<< /Type /XObject /Subtype /Image /Width 240 /Height 160 /Filter /JPXDecode /Length ${jp2.length} >>\nstream\n`, jp2, '\nendstream']]);
  const dark = await quietly(async () => {
    const doc = await (await pdfjs()).getDocument({ data, verbosity: 0, ...appOptions() }).promise;
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const canvas = createCanvas(viewport.width, viewport.height);
    const context = canvas.getContext('2d');
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    await doc.destroy();
    const px = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 0 && px[i] + px[i + 1] + px[i + 2] < 300) n += 1;
    return n;
  });
  assert.ok(dark > 1000, `the scanned bars are drawn: ${dark} dark pixels`);
});
