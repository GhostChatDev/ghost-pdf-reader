import { useEffect, useRef, useState } from 'react';
import { Brush, ChevronDown, ChevronUp, Eraser, Eye, EyeOff, Highlighter, MousePointer2, Plus, Redo2, Trash2, Undo2 } from 'lucide-react';
import { addLayer, defaultLayers, drawOnActive, moveLayer, renameLayer, setActive, shownInOrder, toggleLayer, type Layers } from '../lib/layers';
import { scrollPageBy } from './usePinchZoom';

import {
  createDrawingEngineState,
  handleDrawingPointerDown,
  handleDrawingPointerMove,
  handleDrawingPointerUp,
  liveMarks,
  strokeSegmentWidth,
} from '../lib/storage';
import type { DrawingEngineConfig, DrawingTool, PointerDevice, Stroke, StrokePoint } from '../lib/storage';
export {
  createDrawingEngineState,
  handleDrawingPointerDown,
  handleDrawingPointerMove,
  handleDrawingPointerUp,
  strokeSegmentWidth,
};
export type { DrawingEngineConfig, DrawingTool, PointerDevice, Stroke, StrokePoint };

export function DrawingToolbar({ tool, color, size, opacity, canUndo, canRedo, hasStrokes, onTool, onColor, onSize, onOpacity, onUndo, onRedo, onClear, layers, onLayers, onDeleteLayer }: {
  tool: DrawingTool; color: string; size: number; opacity: number; canUndo: boolean; canRedo: boolean; hasStrokes: boolean;
  onTool: (tool: DrawingTool) => void; onColor: (color: string) => void; onSize: (size: number) => void;
  onOpacity: (opacity: number) => void; onUndo: () => void; onRedo: () => void; onClear: () => void;
  layers?: Layers; onLayers?: (layers: Layers) => void; onDeleteLayer?: (id: string) => void;
}) {
  const tools = [{ id: 'select' as const, label: 'Select text', Icon: MousePointer2 }, { id: 'pen' as const, label: 'Pen', Icon: Brush }, { id: 'pencil' as const, label: 'Pencil', Icon: Brush }, { id: 'marker' as const, label: 'Marker', Icon: Highlighter }, { id: 'highlighter' as const, label: 'Highlighter', Icon: Highlighter }, { id: 'note' as const, label: 'Sticky note', Icon: Brush }, { id: 'eraser' as const, label: 'Eraser', Icon: Eraser }];
  return <div className="drawing-toolbar" aria-label="Drawing tools">
    <div className="drawing-tools">{tools.map(({ id, label, Icon }) => <button key={id} className={`icon-button ${tool === id ? 'active' : ''}`} aria-label={label} aria-pressed={tool === id} title={label} onClick={() => onTool(id)}><Icon size={18} /></button>)}</div>
    <div className="drawing-colors" aria-label="Stroke colour">{['#172a26', '#00a38f', '#e7b83f', '#e56b6f'].map((value) => <button key={value} className={`color-swatch ${color === value ? 'active' : ''}`} style={{ '--swatch': value } as React.CSSProperties} aria-label={`Use ${value} ink`} aria-pressed={color === value} onClick={() => onColor(value)} />)}<label className="custom-color" title="Custom ink colour"><span className="visually-hidden">Custom ink colour</span><input type="color" value={color} onChange={(event) => onColor(event.target.value)} /></label></div>
    <label className="drawing-range">Size <input aria-label="Brush size" type="range" min="2" max="32" value={size} onChange={(event) => onSize(Number(event.target.value))} /><output>{size}</output></label>
    <label className="drawing-range">Opacity <input aria-label="Brush opacity" type="range" min="10" max="100" value={Math.round(opacity * 100)} onChange={(event) => onOpacity(Number(event.target.value) / 100)} /><output>{Math.round(opacity * 100)}%</output></label>
    <div className="drawing-history"><button className="icon-button" aria-label="Undo drawing" title="Undo" disabled={!canUndo} onClick={onUndo}><Undo2 size={18} /></button><button className="icon-button" aria-label="Redo drawing" title="Redo" disabled={!canRedo} onClick={onRedo}><Redo2 size={18} /></button><button className="icon-button" aria-label="Clear page drawing" title="Clear page drawing" disabled={!hasStrokes} onClick={onClear}><Trash2 size={18} /></button></div>
    {layers && onLayers && <LayersPanel layers={layers} onLayers={onLayers} onDelete={onDeleteLayer} />}
  </div>;
}

// Layers, Procreate-style (lib/layers.ts): top layer first, as in Procreate. Tap a name to draw on that layer (a hidden
// one is shown again), the eye hides or shows it, the arrows reorder it, double-click renames it.
function LayersPanel({ layers, onLayers, onDelete }: { layers: Layers; onLayers: (layers: Layers) => void; onDelete?: (id: string) => void }) {
  const list = [...layers.layers].reverse();
  return <div className="drawing-layers" aria-label="Layers">
    <ul>{list.map((layer, i) => <li key={layer.id} className={layer.id === layers.active ? 'active' : ''}>
      <button className="icon-button" aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`} aria-pressed={layer.visible} title={layer.visible ? 'Hide' : 'Show'} onClick={() => onLayers(toggleLayer(layers, layer.id))}>{layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>
      <button className="layer-name" aria-label={`Draw on ${layer.name}`} aria-pressed={layer.id === layers.active} onClick={() => { const picked = setActive(layers, layer.id); onLayers(layer.visible ? picked : toggleLayer(picked, layer.id)); }} onDoubleClick={() => { const name = window.prompt('Layer name', layer.name); if (name !== null) onLayers(renameLayer(layers, layer.id, name)); }}>{layer.name}</button>
      <button className="icon-button" aria-label={`Move ${layer.name} up`} title="Up" disabled={i === 0} onClick={() => onLayers(moveLayer(layers, layer.id, 1))}><ChevronUp size={16} /></button>
      <button className="icon-button" aria-label={`Move ${layer.name} down`} title="Down" disabled={i === list.length - 1} onClick={() => onLayers(moveLayer(layers, layer.id, -1))}><ChevronDown size={16} /></button>
      {onDelete && <button className="icon-button" aria-label={`Delete ${layer.name}`} title="Delete layer" disabled={list.length === 1} onClick={() => onDelete(layer.id)}><Trash2 size={16} /></button>}
    </li>)}</ul>
    <button className="button quiet add-layer" aria-label="Add layer" onClick={() => onLayers(addLayer(layers))}><Plus size={16} />Layer</button>
  </div>;
}

// The drawing switches from Settings (lib/settings.ts) that the engine reads; left out, each is on.
export type DrawingSettings = Pick<DrawingEngineConfig, 'fingerDraws' | 'penOnlyAfterPen' | 'twoFingerMove' | 'twoFingerUndo' | 'pressure' | 'sideButtonErases'>;

export function DrawingLayer({ width, height, tool, color, size, opacity, strokes, layers, onChange, onPinchZoom, onTwoFingerPan, settings, onUndo }: {
  width: number; height: number; tool: DrawingTool; color: string; size: number; opacity: number; strokes: Stroke[]; layers?: Layers; onChange: (strokes: Stroke[]) => void;
  onPinchZoom?: (scaleRatio: number) => void; onTwoFingerPan?: (dx: number, dy: number) => void; settings?: DrawingSettings; onUndo?: () => void;
}) {
  const [, setTick] = useState(0);
  const engine = useRef(createDrawingEngineState());
  useEffect(() => {
    const st = engine.current;
    st.draft = null;
    st.erased = new Set();
    st.drawing = false;
    st.activePointerId = null;
    st.touchPoints.clear();
    st.pinchState = null;
    st.isGesture = false;
    st.extra.clear();
    st.pending = null;
    st.tap = null;
    setTick((t) => t + 1);
  }, [width, height, tool]);
  function getConfig(): DrawingEngineConfig {
    // Drawing and the eraser touch the layer you picked only (lib/layers.ts).
    const { strokes: mine, onActive } = drawOnActive(strokes, layers ?? defaultLayers());
    return { width, height, tool, color, size, opacity, strokes: mine, onChange: (next: Stroke[]) => onChange(onActive(next)), onPinchZoom, onTwoFingerPan, onUndo, ...settings };
  }
  // Two fingers (pinch and pan) are the page's gesture now (usePinchZoom: live, then sharp); here they only stop a stroke.
  function down(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const res = handleDrawingPointerDown(engine.current, {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      pressure: event.pressure,
      buttons: event.buttons,
      clientX: event.clientX,
      clientY: event.clientY,
      box,
    }, getConfig());
    if (res.prevented) event.preventDefault();
    if (res.captured) {
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    }
    setTick((t) => t + 1);
  }
  function move(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const res = handleDrawingPointerMove(engine.current, {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      pressure: event.pressure,
      buttons: event.buttons,
      clientX: event.clientX,
      clientY: event.clientY,
      box,
    }, getConfig());
    if (res.prevented) event.preventDefault();
    if (res.scroll) scrollPageBy(event.currentTarget, -res.scroll.dx, -res.scroll.dy); // since a pen was used, a finger moves the page
    setTick((t) => t + 1);
  }
  function up(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    handleDrawingPointerUp(engine.current, {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      pressure: event.pressure,
      buttons: event.buttons,
      clientX: event.clientX,
      clientY: event.clientY,
      box,
    }, getConfig());
    setTick((t) => t + 1);
  }
  const { drafts, erased } = liveMarks(engine.current); // lines still being drawn (two fingers: two of them)
  const visible = shownInOrder(strokes, layers ?? defaultLayers()).filter((stroke) => !erased.has(stroke.id)); // hidden layers aren't drawn
  const shown = [...visible, ...drafts];
  return <svg className={`drawing-layer tool-${tool}`} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-label="Page drawing layer" onContextMenu={(event) => { if (tool !== 'select') event.preventDefault(); }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    {shown.map((stroke) => stroke.tool === 'note' && stroke.points[0] ? <g key={stroke.id} transform={`translate(${stroke.points[0].x},${stroke.points[0].y})`}><rect width="140" height="54" rx="6" fill="#fff3b0" stroke={stroke.color} /><text x="8" y="22" fontSize="12" fill="#232726">{(stroke.noteText || '').slice(0, 22)}</text></g> : <g key={stroke.id} data-tool={stroke.tool} data-pointer-type={stroke.pointerType || 'mouse'} opacity={stroke.tool === 'highlighter' ? stroke.opacity * 0.42 : stroke.opacity} style={{ mixBlendMode: stroke.tool === 'highlighter' ? 'multiply' : 'normal' }}>{stroke.points.slice(1).map((p, index) => { const previous = stroke.points[index]; const middleX = (previous.x + p.x) / 2; const middleY = (previous.y + p.y) / 2; const segWidth = strokeSegmentWidth(stroke, previous, p); return <path key={index} d={`M ${previous.x} ${previous.y} Q ${previous.x} ${previous.y} ${middleX} ${middleY} T ${p.x} ${p.y}`} fill="none" stroke={stroke.color} strokeWidth={segWidth} strokeLinecap="round" strokeLinejoin="round" />; })}</g>)}
  </svg>;
}
