import { useEffect, useRef, useState } from 'react';
import { Brush, Eraser, Highlighter, MousePointer2, Redo2, Trash2, Undo2 } from 'lucide-react';

export type DrawingTool = 'select' | 'pen' | 'pencil' | 'marker' | 'highlighter' | 'eraser' | 'note';
export type StrokePoint = { x: number; y: number; pressure: number };
export type Stroke = { id: string; tool: 'pen' | 'pencil' | 'marker' | 'highlighter' | 'note'; color: string; size: number; opacity: number; points: StrokePoint[]; noteText?: string };

export function DrawingToolbar({ tool, color, size, opacity, canUndo, canRedo, hasStrokes, onTool, onColor, onSize, onOpacity, onUndo, onRedo, onClear }: {
  tool: DrawingTool; color: string; size: number; opacity: number; canUndo: boolean; canRedo: boolean; hasStrokes: boolean;
  onTool: (tool: DrawingTool) => void; onColor: (color: string) => void; onSize: (size: number) => void;
  onOpacity: (opacity: number) => void; onUndo: () => void; onRedo: () => void; onClear: () => void;
}) {
  const tools = [{ id: 'select' as const, label: 'Select text', Icon: MousePointer2 }, { id: 'pen' as const, label: 'Pen', Icon: Brush }, { id: 'pencil' as const, label: 'Pencil', Icon: Brush }, { id: 'marker' as const, label: 'Marker', Icon: Highlighter }, { id: 'highlighter' as const, label: 'Highlighter', Icon: Highlighter }, { id: 'note' as const, label: 'Sticky note', Icon: Brush }, { id: 'eraser' as const, label: 'Eraser', Icon: Eraser }];
  return <div className="drawing-toolbar" aria-label="Drawing tools">
    <div className="drawing-tools">{tools.map(({ id, label, Icon }) => <button key={id} className={`icon-button ${tool === id ? 'active' : ''}`} aria-label={label} aria-pressed={tool === id} title={label} onClick={() => onTool(id)}><Icon size={18} /></button>)}</div>
    <div className="drawing-colors" aria-label="Stroke colour">{['#172a26', '#00a38f', '#e7b83f', '#e56b6f'].map((value) => <button key={value} className={`color-swatch ${color === value ? 'active' : ''}`} style={{ '--swatch': value } as React.CSSProperties} aria-label={`Use ${value} ink`} aria-pressed={color === value} onClick={() => onColor(value)} />)}<label className="custom-color" title="Custom ink colour"><span className="visually-hidden">Custom ink colour</span><input type="color" value={color} onChange={(event) => onColor(event.target.value)} /></label></div>
    <label className="drawing-range">Size <input aria-label="Brush size" type="range" min="2" max="32" value={size} onChange={(event) => onSize(Number(event.target.value))} /><output>{size}</output></label>
    <label className="drawing-range">Opacity <input aria-label="Brush opacity" type="range" min="10" max="100" value={Math.round(opacity * 100)} onChange={(event) => onOpacity(Number(event.target.value) / 100)} /><output>{Math.round(opacity * 100)}%</output></label>
    <div className="drawing-history"><button className="icon-button" aria-label="Undo drawing" title="Undo" disabled={!canUndo} onClick={onUndo}><Undo2 size={18} /></button><button className="icon-button" aria-label="Redo drawing" title="Redo" disabled={!canRedo} onClick={onRedo}><Redo2 size={18} /></button><button className="icon-button" aria-label="Clear page drawing" title="Clear page drawing" disabled={!hasStrokes} onClick={onClear}><Trash2 size={18} /></button></div>
  </div>;
}

export function DrawingLayer({ width, height, tool, color, size, opacity, strokes, onChange }: {
  width: number; height: number; tool: DrawingTool; color: string; size: number; opacity: number; strokes: Stroke[]; onChange: (strokes: Stroke[]) => void;
}) {
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [erased, setErased] = useState<Set<string>>(new Set());
  const drawing = useRef(false);
  const visible = strokes.filter((stroke) => !erased.has(stroke.id));
  useEffect(() => { setDraft(null); setErased(new Set()); drawing.current = false; }, [width, height, tool]);
  function point(event: React.PointerEvent<SVGSVGElement>): StrokePoint {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - box.left) * width / box.width, y: (event.clientY - box.top) * height / box.height, pressure: event.pressure > 0 ? event.pressure : 0.5 };
  }
  function nearStroke(p: StrokePoint, stroke: Stroke) { const radius = Math.max(12, stroke.size); return stroke.points.some((item) => Math.hypot(item.x - p.x, item.y - p.y) <= radius); }
  function down(event: React.PointerEvent<SVGSVGElement>) {
    if (tool === 'select') return;
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true;
    const p = point(event);
    if (tool === 'eraser') setErased(new Set(strokes.filter((stroke) => nearStroke(p, stroke)).map((stroke) => stroke.id)));
    else if (tool === 'note') {
      drawing.current = false;
      const text = window.prompt('Sticky note text:');
      if (text && text.trim()) onChange([...strokes, { id: crypto.randomUUID(), tool: 'note', color, size, opacity, points: [p], noteText: text.trim() }]);
    } else setDraft({ id: crypto.randomUUID(), tool, color, size: tool === 'pencil' ? Math.max(2, size * 0.6) : tool === 'marker' ? size * 1.5 : size, opacity: tool === 'pencil' ? opacity * 0.7 : opacity, points: [p] });
  }
  function move(event: React.PointerEvent<SVGSVGElement>) {
    if (!drawing.current) return;
    const p = point(event);
    if (tool === 'eraser') { const hits = strokes.filter((stroke) => !erased.has(stroke.id) && nearStroke(p, stroke)).map((stroke) => stroke.id); if (hits.length) setErased((current) => new Set([...current, ...hits])); }
    else setDraft((current) => current ? { ...current, points: [...current.points, p] } : null);
  }
  function up() {
    if (!drawing.current) return;
    drawing.current = false;
    if (tool === 'eraser') onChange(strokes.filter((stroke) => !erased.has(stroke.id)));
    else if (draft && draft.points.length > 1) onChange([...strokes, draft]);
    setDraft(null); setErased(new Set());
  }
  const shown = draft ? [...visible, draft] : visible;
  return <svg className={`drawing-layer tool-${tool}`} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-label="Page drawing layer" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    {shown.map((stroke) => stroke.tool === 'note' && stroke.points[0] ? <g key={stroke.id} transform={`translate(${stroke.points[0].x},${stroke.points[0].y})`}><rect width="140" height="54" rx="6" fill="#fff3b0" stroke={stroke.color} /><text x="8" y="22" fontSize="12" fill="#232726">{(stroke.noteText || '').slice(0, 22)}</text></g> : <g key={stroke.id} opacity={stroke.tool === 'highlighter' ? stroke.opacity * 0.42 : stroke.opacity} style={{ mixBlendMode: stroke.tool === 'highlighter' ? 'multiply' : 'normal' }}>{stroke.points.slice(1).map((p, index) => { const previous = stroke.points[index]; const middleX = (previous.x + p.x) / 2; const middleY = (previous.y + p.y) / 2; const width = stroke.size * (0.55 + (previous.pressure + p.pressure) / 2); return <path key={index} d={`M ${previous.x} ${previous.y} Q ${previous.x} ${previous.y} ${middleX} ${middleY} T ${p.x} ${p.y}`} fill="none" stroke={stroke.color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />; })}</g>)}
  </svg>;
}
