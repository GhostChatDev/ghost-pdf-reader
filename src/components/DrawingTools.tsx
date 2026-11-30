import { useEffect, useRef, useState } from 'react';
import { Brush, ChevronDown, ChevronUp, Eraser, Eye, EyeOff, Highlighter, ImagePlus, Layers3, MousePointer2, Plus, Redo2, Trash2, Undo2 } from 'lucide-react';
import { BACKGROUND, addLayer, backgroundOf, defaultLayers, drawOnActive, fitInside, layerStack, moveLayer, opacityOf, photosOf, renameLayer, setActive, setBackground, setFill, setOpacity, toggleLayer, type Layers } from '../lib/layers';
import { usePhotoUrls } from '../lib/layer-photos';
import { scrollPageBy } from './usePinchZoom';

import {
  createDrawingEngineState,
  handleDrawingPointerDown,
  handleDrawingPointerMove,
  handleDrawingPointerUp,
  liveMarks,
  strokeSegmentWidth,
  toPageUnits,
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

export function DrawingToolbar({ tool, color, size, opacity, canUndo, canRedo, hasStrokes, onTool, onColor, onSize, onOpacity, onUndo, onRedo, onClear, layers, onLayers, onDeleteLayer, onAddPhoto }: {
  tool: DrawingTool; color: string; size: number; opacity: number; canUndo: boolean; canRedo: boolean; hasStrokes: boolean;
  onTool: (tool: DrawingTool) => void; onColor: (color: string) => void; onSize: (size: number) => void;
  onOpacity: (opacity: number) => void; onUndo: () => void; onRedo: () => void; onClear: () => void;
  layers?: Layers; onLayers?: (layers: Layers) => void; onDeleteLayer?: (id: string) => void;
  onAddPhoto?: (file: File) => Promise<string>; // '' when added, else a short message
}) {
  // The layer list waits behind a Layers button, like Procreate: closed on a phone, where it filled the screen and left
  // no page to draw on; open on an iPad or a Mac, where there's room.
  const [layersOpen, setLayersOpen] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 900px)').matches);
  const tools = [{ id: 'select' as const, label: 'Select text', Icon: MousePointer2 }, { id: 'pen' as const, label: 'Pen', Icon: Brush }, { id: 'pencil' as const, label: 'Pencil', Icon: Brush }, { id: 'marker' as const, label: 'Marker', Icon: Highlighter }, { id: 'highlighter' as const, label: 'Highlighter', Icon: Highlighter }, { id: 'note' as const, label: 'Sticky note', Icon: Brush }, { id: 'eraser' as const, label: 'Eraser', Icon: Eraser }];
  return <div className="drawing-toolbar" aria-label="Drawing tools">
    <div className="drawing-tools">{tools.map(({ id, label, Icon }) => <button key={id} className={`icon-button ${tool === id ? 'active' : ''}`} aria-label={label} aria-pressed={tool === id} title={label} onClick={() => onTool(id)}><Icon size={18} /></button>)}</div>
    <div className="drawing-colors" aria-label="Stroke colour">{['#172a26', '#00a38f', '#e7b83f', '#e56b6f'].map((value) => <button key={value} className={`color-swatch ${color === value ? 'active' : ''}`} style={{ '--swatch': value } as React.CSSProperties} aria-label={`Use ${value} ink`} aria-pressed={color === value} onClick={() => onColor(value)} />)}<label className="custom-color" title="Custom ink colour"><span className="visually-hidden">Custom ink colour</span><input type="color" value={color} onChange={(event) => onColor(event.target.value)} /></label></div>
    <label className="drawing-range">Size <input aria-label="Brush size" type="range" min="2" max="32" value={size} onChange={(event) => onSize(Number(event.target.value))} /><output>{size}</output></label>
    <label className="drawing-range">Opacity <input aria-label="Brush opacity" type="range" min="10" max="100" value={Math.round(opacity * 100)} onChange={(event) => onOpacity(Number(event.target.value) / 100)} /><output>{Math.round(opacity * 100)}%</output></label>
    <div className="drawing-history"><button className="icon-button" aria-label="Undo drawing" title="Undo" disabled={!canUndo} onClick={onUndo}><Undo2 size={18} /></button><button className="icon-button" aria-label="Redo drawing" title="Redo" disabled={!canRedo} onClick={onRedo}><Redo2 size={18} /></button><button className="icon-button" aria-label="Clear page drawing" title="Clear page drawing" disabled={!hasStrokes} onClick={onClear}><Trash2 size={18} /></button></div>
    {layers && onLayers && <button className={`button quiet layers-toggle ${layersOpen ? 'is-open' : ''}`} aria-label="Layers" aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}><Layers3 size={17} />Layers<ChevronDown size={15} aria-hidden="true" /></button>}
    {layers && onLayers && layersOpen && <LayersPanel layers={layers} onLayers={onLayers} onDelete={onDeleteLayer} onAddPhoto={onAddPhoto} />}
  </div>;
}

// Layers, Procreate-style (lib/layers.ts): top layer first, as in Procreate, and the Background last. Tap a name to draw
// on that layer (a hidden one is shown again), the eye hides or shows it, the arrows reorder it, double-click renames
// it. Under each: its opacity, and a fill colour for a plain layer. Add photo makes a picture its own layer.
function LayersPanel({ layers, onLayers, onDelete, onAddPhoto }: { layers: Layers; onLayers: (layers: Layers) => void; onDelete?: (id: string) => void; onAddPhoto?: (file: File) => Promise<string> }) {
  const list = [...layers.layers].reverse();
  const background = backgroundOf(layers);
  const urls = usePhotoUrls(photosOf(layers));
  const picker = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState('');
  const eye = (id: string, name: string, visible: boolean) => <button className="icon-button" aria-label={`${visible ? 'Hide' : 'Show'} ${name}`} aria-pressed={visible} title={visible ? 'Hide' : 'Show'} onClick={() => onLayers(toggleLayer(layers, id))}>{visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>;
  const opacity = (id: string, name: string, value: number) => <label className="layer-opacity"><span>Opacity</span><input type="range" min="0" max="100" aria-label={`${name} opacity`} value={Math.round(value * 100)} onChange={(event) => onLayers(setOpacity(layers, id, Number(event.target.value) / 100))} /><output>{Math.round(value * 100)}%</output></label>;
  // A colour that can be off (none): the chip turns it on (white, as in Procreate) or off; the swatch picks it.
  const colour = (chip: string, label: string, pick: string, value: string | undefined, set: (color: string | undefined) => void) => <span className="layer-colour"><button className="layer-chip" aria-label={label} aria-pressed={Boolean(value)} onClick={() => set(value ? undefined : '#ffffff')}>{chip}</button>{value && <input type="color" aria-label={pick} value={value} onChange={(event) => set(event.target.value)} />}</span>;
  async function addPhoto(file: File | undefined) {
    if (!file || !onAddPhoto) return;
    setAdding(true); setNote('');
    try { setNote(await onAddPhoto(file)); } finally { setAdding(false); }
  }
  return <div className="drawing-layers" aria-label="Layers">
    <ul>{list.map((layer, i) => <li key={layer.id} className={layer.id === layers.active ? 'active' : ''}>
      {eye(layer.id, layer.name, layer.visible)}
      <button className="layer-name" aria-label={`Draw on ${layer.name}`} aria-pressed={layer.id === layers.active} onClick={() => { const picked = setActive(layers, layer.id); onLayers(layer.visible ? picked : toggleLayer(picked, layer.id)); }} onDoubleClick={() => { const name = window.prompt('Layer name', layer.name); if (name !== null) onLayers(renameLayer(layers, layer.id, name)); }}>{layer.photo && urls[layer.photo.id] && <img className="layer-thumb" src={urls[layer.photo.id]} alt="" />}<span>{layer.name}</span></button>
      <button className="icon-button" aria-label={`Move ${layer.name} up`} title="Up" disabled={i === 0} onClick={() => onLayers(moveLayer(layers, layer.id, 1))}><ChevronUp size={16} /></button>
      <button className="icon-button" aria-label={`Move ${layer.name} down`} title="Down" disabled={i === list.length - 1} onClick={() => onLayers(moveLayer(layers, layer.id, -1))}><ChevronDown size={16} /></button>
      {onDelete && <button className="icon-button" aria-label={`Delete ${layer.name}`} title="Delete layer" disabled={list.length === 1} onClick={() => onDelete(layer.id)}><Trash2 size={16} /></button>}
      <div className="layer-extra">
        {opacity(layer.id, layer.name, opacityOf(layer))}
        {layer.photo ? <span className="layer-colour" aria-hidden="true" /> : colour('Fill', `Fill ${layer.name}`, `Pick the ${layer.name} fill colour`, layer.fill, (fill) => onLayers(setFill(layers, layer.id, fill)))}
      </div>
    </li>)}
    <li className="layer-background">
      {eye(BACKGROUND, 'Background', background.visible)}
      <span className="layer-name"><span>Background</span></span>
      <div className="layer-extra">
        {background.color ? opacity(BACKGROUND, 'Background', background.opacity) : <span className="layer-opacity" aria-hidden="true" />}
        {colour('Colour', 'Background colour', 'Pick the Background colour', background.color, (color) => onLayers(setBackground(layers, { color })))}
      </div>
    </li></ul>
    <div className="layer-actions">
      <button className="button quiet add-layer" aria-label="Add layer" onClick={() => onLayers(addLayer(layers))}><Plus size={16} />Layer</button>
      {onAddPhoto && <button className="button quiet add-layer" aria-label="Add photo" disabled={adding} onClick={() => picker.current?.click()}><ImagePlus size={16} />{adding ? 'Adding…' : 'Photo'}</button>}
      {onAddPhoto && <input ref={picker} type="file" accept="image/*" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void addPhoto(file); }} />}
    </div>
    {note && <p className="layer-note" role="alert">{note}</p>}
  </div>;
}

// The drawing switches from Settings (lib/settings.ts) that the engine reads; left out, each is on.
export type DrawingSettings = Pick<DrawingEngineConfig, 'fingerDraws' | 'penOnlyAfterPen' | 'twoFingerMove' | 'twoFingerUndo' | 'pressure' | 'sideButtonErases'>;

// width and height: the page on screen (pixels); pageWidth and pageHeight: the same page at 100% (page units). Lines are
// kept in page units, so they stay on their spot of the page at every zoom (and the exports, which draw the page at
// 100%, put them where they were drawn). The brush size is on screen while drawing, like Procreate: zoom in to draw finer.
export function DrawingLayer({ width, height, pageWidth = width, pageHeight = height, tool, color, size, opacity, strokes, layers, onChange, onPinchZoom, onTwoFingerPan, settings, onUndo }: {
  width: number; height: number; pageWidth?: number; pageHeight?: number; tool: DrawingTool; color: string; size: number; opacity: number; strokes: Stroke[]; layers?: Layers; onChange: (strokes: Stroke[]) => void;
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
  const scale = pageWidth > 0 ? width / pageWidth : 1; // screen pixels per page unit: the zoom this page is drawn at
  // Lines kept the old way (screen pixels) are pinned once into page units, where they show now.
  useEffect(() => {
    if (width > 0 && pageWidth > 0 && strokes.some((stroke) => stroke.unit !== 'page')) onChange(toPageUnits(strokes, scale));
  }, [strokes, width, pageWidth]); // eslint-disable-line react-hooks/exhaustive-deps
  function getConfig(): DrawingEngineConfig {
    // Drawing and the eraser touch the layer you picked only (lib/layers.ts).
    const { strokes: mine, onActive } = drawOnActive(strokes, layers ?? defaultLayers());
    return { width: pageWidth, height: pageHeight, tool, color, size: size / scale, hitRadius: 12 / scale, opacity, strokes: mine, onChange: (next: Stroke[]) => onChange(onActive(next)), onPinchZoom, onTwoFingerPan, onUndo, ...settings };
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
  // What's shown, Procreate-style (lib/layers.ts layerStack, the same list the exports paint): the Background, then each
  // visible layer bottom to top as one group at its opacity, with its fill, its photo fitted inside the page (in page
  // units, so it zooms with the page) and its strokes. Hidden layers aren't drawn.
  const shownLayers = layers ?? defaultLayers();
  const stack = layerStack(strokes, shownLayers);
  const urls = usePhotoUrls(photosOf(shownLayers));
  const paint = (stroke: Stroke) => stroke.tool === 'note' && stroke.points[0] ? <g key={stroke.id} transform={`translate(${stroke.points[0].x},${stroke.points[0].y})`}><rect width="140" height="54" rx="6" fill="#fff3b0" stroke={stroke.color} /><text x="8" y="22" fontSize="12" fill="#232726">{(stroke.noteText || '').slice(0, 22)}</text></g> : <g key={stroke.id} data-tool={stroke.tool} data-pointer-type={stroke.pointerType || 'mouse'} opacity={stroke.tool === 'highlighter' ? stroke.opacity * 0.42 : stroke.opacity} style={{ mixBlendMode: stroke.tool === 'highlighter' ? 'multiply' : 'normal' }}>{stroke.points.slice(1).map((p, index) => { const previous = stroke.points[index]; const middleX = (previous.x + p.x) / 2; const middleY = (previous.y + p.y) / 2; const segWidth = strokeSegmentWidth(stroke, previous, p); return <path key={index} d={`M ${previous.x} ${previous.y} Q ${previous.x} ${previous.y} ${middleX} ${middleY} T ${p.x} ${p.y}`} fill="none" stroke={stroke.color} strokeWidth={segWidth} strokeLinecap="round" strokeLinejoin="round" />; })}</g>;
  const draftOnTop = drafts.length > 0 && !stack.layers.some((layer) => layer.id === shownLayers.active); // drawing on a hidden layer
  return <svg className={`drawing-layer tool-${tool}`} viewBox={`0 0 ${pageWidth} ${pageHeight}`} width={width} height={height} aria-label="Page drawing layer" onContextMenu={(event) => { if (tool !== 'select') event.preventDefault(); }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    {stack.background && <rect className="layer-background" x="0" y="0" width={pageWidth} height={pageHeight} fill={stack.background.color} opacity={stack.background.opacity < 1 ? stack.background.opacity : undefined} />}
    {stack.layers.map((layer) => {
      const url = layer.photo && urls[layer.photo.id];
      const box = layer.photo && url ? fitInside(layer.photo.width, layer.photo.height, pageWidth, pageHeight) : null;
      return <g key={layer.id} className="layer" data-layer={layer.id} opacity={layer.opacity < 1 ? layer.opacity : undefined}>
        {layer.fill && <rect className="layer-fill" x="0" y="0" width={pageWidth} height={pageHeight} fill={layer.fill} />}
        {box && <image className="layer-photo" href={url} x={box.x} y={box.y} width={box.width} height={box.height} preserveAspectRatio="none" />}
        {layer.strokes.filter((stroke) => !erased.has(stroke.id)).map(paint)}
        {layer.id === shownLayers.active && drafts.map(paint)}
      </g>;
    })}
    {draftOnTop && drafts.map(paint)}
  </svg>;
}
