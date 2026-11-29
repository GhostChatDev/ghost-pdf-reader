import { useEffect, useRef, useState } from 'react';
import { X, Undo2, Redo2, RotateCw, ArrowUp, ArrowDown, Plus, Copy, Trash2 } from 'lucide-react';
import { buildFlattenedPdf, canvasToJpeg, downloadBytes } from '../lib/pdf-export';

type Item = {
  id: string; type: 'text' | 'rect' | 'image'; x: number; y: number;
  w: number; h: number; color: string; rotation: number; text?: string; img?: HTMLImageElement;
};
type Page = { id: string; bg: string; items: Item[] };
type Snapshot = Page[];
const W = 816, H = 1056;

const TEMPLATES: { name: string; page: Page }[] = [
  { name: 'Cover / Title', page: { id: 't1', bg: '#F7F2E7', items: [
    { id: 'a', type: 'rect', x: 0, y: 0, w: W, h: 8, color: '#0E8A7D', rotation: 0 },
    { id: 'b', type: 'text', x: 60, y: 300, w: 696, h: 120, color: '#2D3130', rotation: 0, text: 'Document Title' },
    { id: 'c', type: 'text', x: 60, y: 430, w: 696, h: 40, color: '#6B6862', rotation: 0, text: 'Subtitle or author' },
  ]}},
  { name: 'Callout / Note', page: { id: 't2', bg: '#ffffff', items: [
    { id: 'a', type: 'rect', x: 60, y: 80, w: W - 120, h: 120, color: '#EFE9DC', rotation: 0 },
    { id: 'b', type: 'text', x: 80, y: 100, w: W - 160, h: 80, color: '#2D3130', rotation: 0, text: 'Key point goes here' },
    { id: 'c', type: 'text', x: 60, y: 240, w: W - 120, h: 60, color: '#2D3130', rotation: 0, text: 'Body text' },
  ]}},
];

function uid() { return crypto.randomUUID(); }
function newPage(bg = '#ffffff'): Page { return { id: uid(), bg, items: [] }; }
function clonePages(pages: Page[]): Page[] { return pages.map((p) => ({ ...p, items: p.items.map((it) => ({ ...it })) })); }

function drawPage(ctx: CanvasRenderingContext2D, page: Page) {
  ctx.save();
  ctx.fillStyle = page.bg; ctx.fillRect(0, 0, W, H);
  for (const item of page.items) {
    ctx.save();
    ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
    ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.translate(-item.w / 2, -item.h / 2);
    if (item.type === 'rect') { ctx.fillStyle = item.color; ctx.fillRect(0, 0, item.w, item.h); }
    if (item.type === 'image' && item.img) ctx.drawImage(item.img, 0, 0, item.w, item.h);
    if (item.type === 'text') {
      ctx.fillStyle = item.color; ctx.font = '28px sans-serif'; ctx.textBaseline = 'top';
      (item.text || '').split('\n').forEach((line, i) => ctx.fillText(line, 0, i * 36, item.w));
    }
    ctx.restore();
  }
  ctx.restore();
}

export default function PageDesigner({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const historyRef = useRef<Snapshot[]>([]);
  const futureRef = useRef<Snapshot[]>([]);
  const [pages, setPagesState] = useState<Page[]>([newPage()]);
  const [current, setCurrent] = useState(0);
  const [selected, setSelected] = useState('');
  const [color, setColor] = useState('#2d3130');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);

  const page = pages[current] ?? pages[0];
  const active = page.items.find((it) => it.id === selected);

  function setPages(next: Page[], saveHistory = true) {
    if (saveHistory) { historyRef.current = [...historyRef.current, clonePages(pages)]; futureRef.current = []; }
    setPagesState(next);
  }
  function undo() {
    const prev = historyRef.current.pop();
    if (!prev) return;
    futureRef.current = [...futureRef.current, clonePages(pages)];
    setPagesState(prev);
  }
  function redo() {
    const next = futureRef.current.pop();
    if (!next) return;
    historyRef.current = [...historyRef.current, clonePages(pages)];
    setPagesState(next);
  }

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) drawPage(ctx, page);
  }, [page]);

  function updateItem(patch: Partial<Item>) {
    setPages(pages.map((p, i) => i !== current ? p : { ...p, items: p.items.map((it) => it.id === selected ? { ...it, ...patch } : it) }));
  }
  function addItem(item: Omit<Item, 'id' | 'rotation'>) {
    const id = uid();
    setPages(pages.map((p, i) => i !== current ? p : { ...p, items: [...p.items, { ...item, id, rotation: 0 }] }));
    setSelected(id);
  }
  function deleteItem() {
    setPages(pages.map((p, i) => i !== current ? p : { ...p, items: p.items.filter((it) => it.id !== selected) }));
    setSelected('');
  }
  function moveLayer(dir: 1 | -1) {
    setPages(pages.map((p, i) => {
      if (i !== current) return p;
      const idx = p.items.findIndex((it) => it.id === selected);
      if (idx < 0) return p;
      const next = [...p.items];
      const to = idx + dir;
      if (to < 0 || to >= next.length) return p;
      [next[idx], next[to]] = [next[to], next[idx]];
      return { ...p, items: next };
    }));
  }
  function addPage() { setPages([...pages, newPage(page.bg)]); setCurrent(pages.length); }
  function duplicatePage() {
    const copy: Page = { ...page, id: uid(), items: page.items.map((it) => ({ ...it, id: uid() })) };
    const next = [...pages]; next.splice(current + 1, 0, copy);
    setPages(next); setCurrent(current + 1);
  }
  function deletePage() {
    if (pages.length === 1) return;
    const next = pages.filter((_, i) => i !== current);
    setPages(next); setCurrent(Math.min(current, next.length - 1));
  }
  function reorderPage(dir: 1 | -1) {
    const to = current + dir;
    if (to < 0 || to >= pages.length) return;
    const next = [...pages]; [next[current], next[to]] = [next[to], next[current]];
    setPages(next); setCurrent(to);
  }
  function applyTemplate(t: typeof TEMPLATES[0]) {
    const p: Page = { id: uid(), bg: t.page.bg, items: t.page.items.map((it) => ({ ...it, id: uid() })) };
    setPages([p]); setCurrent(0); setSelected(''); setShowTemplates(false);
  }

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  function imageFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Choose an image file.'); return; }
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); const s = Math.min(400 / img.width, 400 / img.height, 1); addItem({ type: 'image', x: 80, y: 80, w: img.width * s, h: img.height * s, color, img }); setError(''); };
    img.onerror = () => { URL.revokeObjectURL(url); setError('Could not open image.'); };
    img.src = url;
  }

  async function renderCanvas(p: Page): Promise<HTMLCanvasElement> {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d')!; drawPage(ctx, p); return c;
  }
  async function exportPng() {
    setBusy(true); setError('');
    try {
      const c = await renderCanvas(page);
      c.toBlob((blob) => { if (!blob) { setError('Export failed.'); return; } const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = 'pip-page.png'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }, 'image/png');
    } catch { setError('PNG export failed.'); } finally { setBusy(false); }
  }
  async function exportPdf() {
    setBusy(true); setError('');
    try {
      const imgs = [];
      for (const p of pages) { const c = await renderCanvas(p); imgs.push({ width: W, height: H, jpegBytes: await canvasToJpeg(c) }); }
      downloadBytes(buildFlattenedPdf(imgs), 'pip-document.pdf', 'application/pdf');
    } catch { setError('PDF export failed.'); } finally { setBusy(false); }
  }

  const btn = (label: string, onClick: () => void, disabled = false) => (
    <button key={label} type="button" className="button quiet" onClick={onClick} disabled={disabled}>{label}</button>
  );

  return (
    <div className="modal-backdrop">
      <section className="privacy-dialog" role="dialog" aria-modal="true" aria-labelledby="designer-title" style={{ width: 'min(1000px,96vw)', maxWidth: 1000 }}>
        <button className="icon-button modal-close" aria-label="Close page designer" onClick={() => { if (window.confirm('Close? Unsaved changes will be lost.')) onClose(); }}><X size={20} /></button>
        <h2 id="designer-title">Page designer</h2>
        <p>Drag items to move. Use controls to resize, rotate, layer, and export as PDF or PNG.</p>

        {showTemplates && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0', padding: 8, background: '#EFE9DC', borderRadius: 8 }}>
            <strong>Templates:</strong>
            {TEMPLATES.map((t) => <button key={t.name} type="button" className="button quiet" onClick={() => applyTemplate(t)}>{t.name}</button>)}
            <button type="button" className="button quiet" onClick={() => { setPages([newPage()]); setCurrent(0); setShowTemplates(false); }}>Blank</button>
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', margin: '8px 0' }}>
          {btn('Templates', () => setShowTemplates((v) => !v))}
          {btn('Add text', () => addItem({ type: 'text', x: 80, y: 80, w: 500, h: 72, color, text: 'Your text' }))}
          {btn('Add rect', () => addItem({ type: 'rect', x: 80, y: 80, w: 200, h: 120, color }))}
          <label className="button quiet" style={{ cursor: 'pointer' }}>Add image<input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { imageFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <label>Page bg <input aria-label="Page background" type="color" value={page.bg} onChange={(e) => setPages(pages.map((p, i) => i !== current ? p : { ...p, bg: e.target.value }))} /></label>
          <label>Item color <input aria-label="Item color" type="color" value={active?.color ?? color} onChange={(e) => { setColor(e.target.value); if (active) updateItem({ color: e.target.value }); }} /></label>
          <button type="button" className="button quiet" onClick={undo} disabled={!historyRef.current.length} title="Undo"><Undo2 size={16} /></button>
          <button type="button" className="button quiet" onClick={redo} disabled={!futureRef.current.length} title="Redo"><Redo2 size={16} /></button>
          {btn('Export PNG', () => void exportPng(), busy)}
          {btn('Export PDF', () => void exportPdf(), busy)}
        </div>

        {active && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', margin: '8px 0', padding: 8, background: '#F7F2E7', borderRadius: 8 }}>
            {active.type === 'text' && <label>Text <textarea value={active.text ?? ''} style={{ width: 200, height: 56 }} onChange={(e) => updateItem({ text: e.target.value })} /></label>}
            <label>W <input type="number" min={10} max={W} value={Math.round(active.w)} style={{ width: 64 }} onChange={(e) => updateItem({ w: Math.max(10, Math.min(W, Number(e.target.value) || 10)) })} /></label>
            <label>H <input type="number" min={10} max={H} value={Math.round(active.h)} style={{ width: 64 }} onChange={(e) => updateItem({ h: Math.max(10, Math.min(H, Number(e.target.value) || 10)) })} /></label>
            <button type="button" className="button quiet" onClick={() => updateItem({ rotation: (active.rotation + 90) % 360 })} title="Rotate 90°"><RotateCw size={16} /> {active.rotation}°</button>
            <button type="button" className="button quiet" onClick={() => moveLayer(-1)} title="Send backward"><ArrowDown size={16} /></button>
            <button type="button" className="button quiet" onClick={() => moveLayer(1)} title="Bring forward"><ArrowUp size={16} /></button>
            <button type="button" className="button quiet" onClick={deleteItem} title="Delete item"><Trash2 size={16} /></button>
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0' }}>
          <strong>Pages ({pages.length}):</strong>
          {pages.map((p, i) => <button key={p.id} type="button" className={`button ${i === current ? 'aqua' : 'quiet'}`} style={{ minWidth: 40 }} onClick={() => { setCurrent(i); setSelected(''); }}>{i + 1}</button>)}
          <button type="button" className="button quiet" onClick={addPage} title="Add page"><Plus size={16} /></button>
          <button type="button" className="button quiet" onClick={duplicatePage} title="Duplicate page"><Copy size={16} /></button>
          <button type="button" className="button quiet" onClick={deletePage} disabled={pages.length === 1} title="Delete page"><Trash2 size={16} /></button>
          <button type="button" className="button quiet" onClick={() => reorderPage(-1)} disabled={current === 0} title="Move page left">←</button>
          <button type="button" className="button quiet" onClick={() => reorderPage(1)} disabled={current === pages.length - 1} title="Move page right">→</button>
        </div>

        {error && <p role="alert">{error}</p>}
        <canvas ref={canvasRef} width={W} height={H} aria-label="Design canvas; drag items to move"
          style={{ display: 'block', width: 'min(100%,500px)', height: 'auto', border: '1px solid #6b6862', touchAction: 'none', margin: '8px auto' }}
          onPointerDown={(e) => { const pt = pos(e); const hit = [...page.items].reverse().find((it) => pt.x >= it.x && pt.x <= it.x + it.w && pt.y >= it.y && pt.y <= it.y + it.h); setSelected(hit?.id ?? ''); if (hit) { dragRef.current = { id: hit.id, dx: pt.x - hit.x, dy: pt.y - hit.y }; e.currentTarget.setPointerCapture(e.pointerId); } }}
          onPointerMove={(e) => { if (!dragRef.current) return; const pt = pos(e); const d = dragRef.current; setPages(pages.map((p, i) => i !== current ? p : { ...p, items: p.items.map((it) => it.id === d.id ? { ...it, x: Math.max(0, Math.min(W - it.w, pt.x - d.dx)), y: Math.max(0, Math.min(H - it.h, pt.y - d.dy)) } : it) }), false); }}
          onPointerUp={() => { dragRef.current = null; }}
          onPointerCancel={() => { dragRef.current = null; }}
        />
      </section>
    </div>
  );
}
