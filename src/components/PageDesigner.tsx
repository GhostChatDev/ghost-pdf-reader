import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

type Item = { id: string; type: 'text' | 'rectangle' | 'image'; x: number; y: number; width: number; height: number; color: string; text?: string; image?: HTMLImageElement };
const WIDTH = 816, HEIGHT = 1056;

export default function PageDesigner({ onClose }: { onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState('');
  const [background, setBackground] = useState('#ffffff');
  const [color, setColor] = useState('#2d3130');
  const [error, setError] = useState('');
  const active = items.find((item) => item.id === selected);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = background; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (const item of items) {
      if (item.type === 'rectangle') { ctx.fillStyle = item.color; ctx.fillRect(item.x, item.y, item.width, item.height); }
      if (item.type === 'image' && item.image) ctx.drawImage(item.image, item.x, item.y, item.width, item.height);
      if (item.type === 'text') {
        ctx.fillStyle = item.color; ctx.font = '28px sans-serif'; ctx.textBaseline = 'top';
        (item.text || '').split('\n').forEach((line, index) => ctx.fillText(line, item.x, item.y + index * 36, item.width));
      }
    }
  }, [items, background]);
  function add(item: Omit<Item, 'id'>) { const id = crypto.randomUUID(); setItems((old) => [...old, { ...item, id }]); setSelected(id); }
  function update(patch: Partial<Item>) { setItems((old) => old.map((item) => item.id === selected ? { ...item, ...patch } : item)); }
  function position(event: React.PointerEvent<HTMLCanvasElement>) { const rect = event.currentTarget.getBoundingClientRect(); return { x: (event.clientX - rect.left) * WIDTH / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height }; }
  function imageFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Choose an image file.'); return; }
    const url = URL.createObjectURL(file); const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); const scale = Math.min(400 / image.width, 400 / image.height, 1); add({ type: 'image', x: 80, y: 80, width: image.width * scale, height: image.height * scale, color, image }); setError(''); };
    image.onerror = () => { URL.revokeObjectURL(url); setError('This image could not be opened.'); };
    image.src = url;
  }
  function download() {
    canvas.current?.toBlob((blob) => {
      if (!blob) { setError('The image could not be created.'); return; }
      const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'pip-page.png'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }
  return <div className="modal-backdrop"><section className="privacy-dialog" role="dialog" aria-modal="true" aria-labelledby="designer-title" style={{ width: 'min(1000px, 96vw)', maxWidth: '1000px' }}>
    <button className="icon-button modal-close" aria-label="Close page designer" onClick={() => { if (!items.length || window.confirm('Close the designer? Unsaved page changes will be lost.')) onClose(); }}><X size={20} /></button>
    <h2 id="designer-title">Blank page designer</h2><p>Create a single page in this tab. Drag an item to move it, then export a PNG before closing.</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <button className="button quiet" onClick={() => add({ type: 'text', x: 80, y: 80, width: 500, height: 72, color, text: 'Your text' })}>Add text</button>
      <button className="button quiet" onClick={() => add({ type: 'rectangle', x: 80, y: 80, width: 200, height: 120, color })}>Add rectangle</button>
      <label className="button quiet">Add image<input type="file" accept="image/*" onChange={(event) => { imageFile(event.target.files?.[0]); event.target.value = ''; }} /></label>
      <label>Page color <input aria-label="Page color" type="color" value={background} onChange={(event) => setBackground(event.target.value)} /></label>
      <label>Item color <input aria-label="Item color" type="color" value={active?.color ?? color} onChange={(event) => { setColor(event.target.value); if (active) update({ color: event.target.value }); }} /></label>
      <button className="button aqua" onClick={download}>Export page PNG</button>
    </div>
    {active && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', margin: '12px 0' }}>
      {active.type === 'text' && <label>Text <textarea value={active.text ?? ''} onChange={(event) => update({ text: event.target.value, height: Math.max(72, event.target.value.split('\n').length * 36) })} /></label>}
      <label>Width <input type="number" min="20" max={WIDTH} value={Math.round(active.width)} onChange={(event) => update({ width: Math.max(20, Math.min(WIDTH, Number(event.target.value) || 20)) })} /></label>
      {active.type !== 'text' && <label>Height <input type="number" min="20" max={HEIGHT} value={Math.round(active.height)} onChange={(event) => update({ height: Math.max(20, Math.min(HEIGHT, Number(event.target.value) || 20)) })} /></label>}
      <button className="button quiet" onClick={() => { setItems((old) => old.filter((item) => item.id !== selected)); setSelected(''); }}>Delete selected item</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    <canvas ref={canvas} width={WIDTH} height={HEIGHT} aria-label="Page design canvas; drag an item to move it" style={{ display: 'block', width: 'min(100%, 500px)', height: 'auto', border: '1px solid #6b6862', touchAction: 'none', margin: '16px auto' }} onPointerDown={(event) => { const point = position(event); const hit = [...items].reverse().find((item) => point.x >= item.x && point.x <= item.x + item.width && point.y >= item.y && point.y <= item.y + item.height); setSelected(hit?.id ?? ''); if (hit) { drag.current = { id: hit.id, dx: point.x - hit.x, dy: point.y - hit.y }; event.currentTarget.setPointerCapture(event.pointerId); } }} onPointerMove={(event) => { if (!drag.current) return; const point = position(event); const current = drag.current; setItems((old) => old.map((item) => item.id === current.id ? { ...item, x: Math.max(0, Math.min(WIDTH - item.width, point.x - current.dx)), y: Math.max(0, Math.min(HEIGHT - item.height, point.y - current.dy)) } : item)); }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
  </section></div>;
}
