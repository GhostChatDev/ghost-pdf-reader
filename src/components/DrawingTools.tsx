import { useEffect, useRef, useState } from 'react';
import { Brush, Eraser, Highlighter, MousePointer2, Redo2, Trash2, Undo2 } from 'lucide-react';

export type DrawingTool = 'select' | 'pen' | 'pencil' | 'marker' | 'highlighter' | 'eraser' | 'note';
export type PointerDevice = 'pen' | 'mouse' | 'touch';
export type StrokePoint = { x: number; y: number; pressure: number; pointerType?: PointerDevice };
export type Stroke = { id: string; tool: 'pen' | 'pencil' | 'marker' | 'highlighter' | 'note'; color: string; size: number; opacity: number; points: StrokePoint[]; noteText?: string; pointerType?: PointerDevice };

export function strokeSegmentWidth(stroke: Pick<Stroke, 'tool' | 'size' | 'pointerType'>, previous: StrokePoint, current: StrokePoint): number {
  const isStylus = stroke.pointerType === 'pen' || previous.pointerType === 'pen' || current.pointerType === 'pen';
  const pressureSensitive = (stroke.tool === 'pen' || stroke.tool === 'pencil') && (isStylus || (!stroke.pointerType && !previous.pointerType && !current.pointerType && (previous.pressure !== 0.5 || current.pressure !== 0.5)));
  if (!pressureSensitive) return stroke.size;
  const avgPressure = Math.max(0.05, Math.min(1, (previous.pressure + current.pressure) / 2));
  return Number((stroke.size * (0.45 + avgPressure * 1.15)).toFixed(2));
}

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

export function DrawingLayer({ width, height, tool, color, size, opacity, strokes, onChange, onPinchZoom, onTwoFingerPan }: {
  width: number; height: number; tool: DrawingTool; color: string; size: number; opacity: number; strokes: Stroke[]; onChange: (strokes: Stroke[]) => void;
  onPinchZoom?: (scaleRatio: number) => void; onTwoFingerPan?: (dx: number, dy: number) => void;
}) {
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [erased, setErased] = useState<Set<string>>(new Set());
  const drawing = useRef(false);
  const activePointerId = useRef<number | null>(null);
  const stylusActiveUntil = useRef(0);
  const activeStylusPointers = useRef<Set<number>>(new Set());
  const touchPoints = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchState = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const isGesture = useRef(false);
  const visible = strokes.filter((stroke) => !erased.has(stroke.id));
  useEffect(() => {
    setDraft(null); setErased(new Set()); drawing.current = false;
    activePointerId.current = null; touchPoints.current.clear(); pinchState.current = null; isGesture.current = false;
  }, [width, height, tool]);
  function normalizePointerType(raw: string, pressure: number): PointerDevice {
    if (raw === 'pen') return 'pen';
    if (raw === 'touch') return 'touch';
    if (raw === 'mouse') return pressure > 0 && pressure !== 0.5 && pressure !== 1 ? 'pen' : 'mouse';
    return pressure > 0 && pressure !== 0.5 ? 'pen' : 'mouse';
  }
  function point(event: React.PointerEvent<SVGSVGElement>, pType: PointerDevice): StrokePoint {
    const box = event.currentTarget.getBoundingClientRect();
    const safeW = box.width || width || 1;
    const safeH = box.height || height || 1;
    const pressure = pType === 'pen' ? (event.pressure > 0 ? event.pressure : 0.5) : 0.5;
    return { x: (event.clientX - box.left) * width / safeW, y: (event.clientY - box.top) * height / safeH, pressure, pointerType: pType };
  }
  function nearStroke(p: StrokePoint, stroke: Stroke) { const radius = Math.max(12, stroke.size); return stroke.points.some((item) => Math.hypot(item.x - p.x, item.y - p.y) <= radius); }
  function cancelActiveStroke() {
    drawing.current = false;
    activePointerId.current = null;
    setDraft(null);
    setErased(new Set());
  }
  function getTwoTouches() {
    const pts = Array.from(touchPoints.current.values());
    if (pts.length < 2) return null;
    const [a, b] = pts;
    return {
      dist: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
      midX: (a.clientX + b.clientX) / 2,
      midY: (a.clientY + b.clientY) / 2,
    };
  }
  function panContainer(svg: SVGSVGElement, dx: number, dy: number) {
    if (onTwoFingerPan) onTwoFingerPan(dx, dy);
    const stage = svg.closest('.pdf-stage, .continuous-scroll, .pdf-page-wrap, .reader-area') as HTMLElement | null;
    if (stage) {
      stage.scrollLeft -= dx;
      stage.scrollTop -= dy;
    }
  }
  function down(event: React.PointerEvent<SVGSVGElement>) {
    if (tool === 'select') return;
    const pType = normalizePointerType(event.pointerType, event.pressure);
    const now = Date.now();
    if (pType === 'pen') {
      activeStylusPointers.current.add(event.pointerId);
      stylusActiveUntil.current = now + 800;
      if (drawing.current && activePointerId.current !== null && activePointerId.current !== event.pointerId) {
        cancelActiveStroke();
      }
      touchPoints.current.clear();
      pinchState.current = null;
      isGesture.current = false;
    } else if (pType === 'touch') {
      // Palm rejection: ignore finger/palm touches while stylus is active or was just used
      if (activeStylusPointers.current.size > 0 || now < stylusActiveUntil.current) {
        event.preventDefault();
        return;
      }
      touchPoints.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
      if (touchPoints.current.size >= 2) {
        event.preventDefault();
        isGesture.current = true;
        cancelActiveStroke();
        pinchState.current = getTwoTouches();
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
        return;
      }
      if (isGesture.current) return;
    }
    event.preventDefault();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    drawing.current = true;
    activePointerId.current = event.pointerId;
    const p = point(event, pType);
    if (tool === 'eraser') setErased(new Set(strokes.filter((stroke) => nearStroke(p, stroke)).map((stroke) => stroke.id)));
    else if (tool === 'note') {
      drawing.current = false;
      activePointerId.current = null;
      const text = window.prompt('Sticky note text:');
      if (text && text.trim()) onChange([...strokes, { id: crypto.randomUUID(), tool: 'note', color, size, opacity, points: [p], noteText: text.trim(), pointerType: pType }]);
    } else {
      const baseSize = tool === 'pencil' ? Math.max(2, size * 0.6) : tool === 'marker' ? size * 1.5 : size;
      setDraft({ id: crypto.randomUUID(), tool, color, size: baseSize, opacity: tool === 'pencil' ? opacity * 0.7 : opacity, points: [p], pointerType: pType });
    }
  }
  function move(event: React.PointerEvent<SVGSVGElement>) {
    const pType = normalizePointerType(event.pointerType, event.pressure);
    if (pType === 'pen') {
      stylusActiveUntil.current = Date.now() + 800;
    } else if (pType === 'touch') {
      if (activeStylusPointers.current.size > 0 || Date.now() < stylusActiveUntil.current) return;
      if (touchPoints.current.has(event.pointerId)) {
        touchPoints.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
      }
      if (touchPoints.current.size >= 2) {
        event.preventDefault();
        if (drawing.current) cancelActiveStroke();
        isGesture.current = true;
        const nextPinch = getTwoTouches();
        const prevPinch = pinchState.current;
        if (nextPinch && prevPinch) {
          const dx = nextPinch.midX - prevPinch.midX;
          const dy = nextPinch.midY - prevPinch.midY;
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
            panContainer(event.currentTarget, dx, dy);
          }
          if (prevPinch.dist > 8 && nextPinch.dist > 8) {
            const ratio = nextPinch.dist / prevPinch.dist;
            if (Math.abs(ratio - 1) > 0.015) {
              onPinchZoom?.(ratio);
              pinchState.current = nextPinch;
              return;
            }
          }
          pinchState.current = { ...prevPinch, midX: nextPinch.midX, midY: nextPinch.midY };
        } else if (nextPinch) {
          pinchState.current = nextPinch;
        }
        return;
      }
      if (isGesture.current) return;
    }
    if (!drawing.current || (activePointerId.current !== null && event.pointerId !== activePointerId.current)) return;
    const p = point(event, pType);
    if (tool === 'eraser') { const hits = strokes.filter((stroke) => !erased.has(stroke.id) && nearStroke(p, stroke)).map((stroke) => stroke.id); if (hits.length) setErased((current) => new Set([...current, ...hits])); }
    else setDraft((current) => current ? { ...current, points: [...current.points, p] } : null);
  }
  function up(event: React.PointerEvent<SVGSVGElement>) {
    const pType = normalizePointerType(event.pointerType, event.pressure);
    if (pType === 'pen') {
      activeStylusPointers.current.delete(event.pointerId);
      stylusActiveUntil.current = Date.now() + 800;
    } else if (pType === 'touch') {
      touchPoints.current.delete(event.pointerId);
      if (touchPoints.current.size < 2) pinchState.current = null;
      if (isGesture.current) {
        if (touchPoints.current.size === 0) isGesture.current = false;
        cancelActiveStroke();
        return;
      }
    }
    if (!drawing.current || (activePointerId.current !== null && event.pointerId !== activePointerId.current)) return;
    drawing.current = false;
    activePointerId.current = null;
    if (tool === 'eraser') onChange(strokes.filter((stroke) => !erased.has(stroke.id)));
    else if (draft && draft.points.length > 1) onChange([...strokes, draft]);
    setDraft(null); setErased(new Set());
  }
  const shown = draft ? [...visible, draft] : visible;
  return <svg className={`drawing-layer tool-${tool}`} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-label="Page drawing layer" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    {shown.map((stroke) => stroke.tool === 'note' && stroke.points[0] ? <g key={stroke.id} transform={`translate(${stroke.points[0].x},${stroke.points[0].y})`}><rect width="140" height="54" rx="6" fill="#fff3b0" stroke={stroke.color} /><text x="8" y="22" fontSize="12" fill="#232726">{(stroke.noteText || '').slice(0, 22)}</text></g> : <g key={stroke.id} data-tool={stroke.tool} data-pointer-type={stroke.pointerType || 'mouse'} opacity={stroke.tool === 'highlighter' ? stroke.opacity * 0.42 : stroke.opacity} style={{ mixBlendMode: stroke.tool === 'highlighter' ? 'multiply' : 'normal' }}>{stroke.points.slice(1).map((p, index) => { const previous = stroke.points[index]; const middleX = (previous.x + p.x) / 2; const middleY = (previous.y + p.y) / 2; const segWidth = strokeSegmentWidth(stroke, previous, p); return <path key={index} d={`M ${previous.x} ${previous.y} Q ${previous.x} ${previous.y} ${middleX} ${middleY} T ${p.x} ${p.y}`} fill="none" stroke={stroke.color} strokeWidth={segWidth} strokeLinecap="round" strokeLinejoin="round" />; })}</g>)}
  </svg>;
}
