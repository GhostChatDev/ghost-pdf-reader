import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Brush, ChevronDown, ChevronUp, Eraser, Eye, EyeOff, Highlighter, ImagePlus, LassoSelect, Layers3, MousePointer2, Palette, PenLine, Pencil, Plus, Redo2, StickyNote, Trash2, Undo2 } from 'lucide-react';
import { BRUSHES, brushLook, brushWidth, isLibraryBrush } from '../lib/brushes';
import { BACKGROUND, addLayer, backgroundOf, defaultLayers, drawOnActive, fitInside, layerStack, moveLayer, opacityOf, photosOf, renameLayer, setActive, setBackground, setFill, setOpacity, toggleLayer, type Layers } from '../lib/layers';
import { usePhotoUrls } from '../lib/layer-photos';
import { scrollPageBy } from './usePinchZoom';
// Pick: loaded the first time it is used. Offline, or after a new version went live, that load can fail: say so on the
// page instead of taking the whole reader down.
const PickLayer = lazy(() => import('./PickLayer').catch(() => ({ default: PickUnavailable })));
function PickUnavailable() {
  return <p className="layer-note" role="alert" style={{ position: 'absolute', top: 8, left: 8, right: 8, zIndex: 5 }}>Pick could not load. Check your internet connection, then reload PipReader.</p>;
}

import {
  createDrawingEngineState,
  handleDrawingPointerDown,
  handleDrawingPointerMove,
  handleDrawingPointerUp,
  liveMarks,
  noteStroke,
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

// What the engine needs from a pointer event, with how a pen is held (tilt, altitude, azimuth) where the device says.
function pointerInput(event: React.PointerEvent<SVGSVGElement>, box: DOMRect) {
  const native = event.nativeEvent as PointerEvent & { altitudeAngle?: number; azimuthAngle?: number };
  return { pointerId: event.pointerId, pointerType: event.pointerType, pressure: event.pressure, buttons: event.buttons, clientX: event.clientX, clientY: event.clientY, box, tiltX: event.tiltX, tiltY: event.tiltY, altitudeAngle: native.altitudeAngle, azimuthAngle: native.azimuthAngle };
}

export function DrawingToolbar({ tool, color, size, opacity, canUndo, canRedo, hasStrokes, onTool, onColor, onSize, onOpacity, onUndo, onRedo, onClear, layers, onLayers, onDeleteLayer, onAddPhoto }: {
  tool: DrawingTool; color: string; size: number; opacity: number; canUndo: boolean; canRedo: boolean; hasStrokes: boolean;
  onTool: (tool: DrawingTool) => void; onColor: (color: string) => void; onSize: (size: number) => void;
  onOpacity: (opacity: number) => void; onUndo: () => void; onRedo: () => void; onClear: () => void;
  layers?: Layers; onLayers?: (layers: Layers) => void; onDeleteLayer?: (id: string) => void;
  onAddPhoto?: (file: File) => Promise<string>; // '' when added, else a short message
}) {
  // The layer list waits behind a Layers button, like Procreate, closed at first: open, it pushed the page down to 700 px
  // on a phone and 589 px on a Mac, leaving little page to draw on.
  const [layersOpen, setLayersOpen] = useState(false);
  const [brushesOpen, setBrushesOpen] = useState(false); // PipReader's own brushes (lib/brushes.ts)
  const [note, setNote] = useState(''); // why Picture couldn't add its picture
  const [clearing, setClearing] = useState(false); // Clear page drawing asks here, never in the browser's own box
  // Each tool its own icon and its name under it: Pen, Pencil and Sticky note all wore one brush, so the owner took the
  // sticky note for a brush (30 Nov 2026).
  const tools = [{ id: 'select' as const, label: 'Select text', short: 'Select', Icon: MousePointer2 }, { id: 'pick' as const, label: 'Select drawings, notes and pictures', short: 'Pick', Icon: LassoSelect }, { id: 'pen' as const, label: 'Pen', short: 'Pen', Icon: PenLine }, { id: 'pencil' as const, label: 'Pencil', short: 'Pencil', Icon: Pencil }, { id: 'marker' as const, label: 'Marker', short: 'Marker', Icon: Brush }, { id: 'highlighter' as const, label: 'Highlighter', short: 'Highlight', Icon: Highlighter }, { id: 'note' as const, label: 'Sticky note', short: 'Note', Icon: StickyNote }, { id: 'eraser' as const, label: 'Eraser', short: 'Eraser', Icon: Eraser }];
  return <div className="drawing-toolbar" aria-label="Drawing tools">
    <div className="drawing-tools">{tools.map(({ id, label, short, Icon }) => <button key={id} className={`icon-button tool-button ${tool === id ? 'active' : ''}`} aria-label={label} aria-pressed={tool === id} title={label} onClick={() => onTool(id)}><Icon size={18} /><span className="tool-name">{short}</span></button>)}<button className={`icon-button tool-button brushes-toggle ${isLibraryBrush(tool) ? 'active' : ''}`} aria-label="More brushes" title="More brushes" aria-expanded={brushesOpen} aria-pressed={isLibraryBrush(tool)} onClick={() => setBrushesOpen(!brushesOpen)}><Palette size={18} /><span className="tool-name">Brushes</span></button></div>
    {brushesOpen && <div className="brush-library" role="group" aria-label="Brushes">{BRUSHES.map((brush) => <button key={brush.id} type="button" aria-pressed={tool === brush.id} onClick={() => { onTool(brush.id); setBrushesOpen(false); }}><BrushSample tool={brush.id} color={color} /><span><strong>{brush.label}</strong><small>{brush.hint}</small></span></button>)}</div>}
    <div className="drawing-colors" aria-label="Stroke colour">{['#172a26', '#00a38f', '#e7b83f', '#e56b6f'].map((value) => <button key={value} className={`color-swatch ${color === value ? 'active' : ''}`} style={{ '--swatch': value } as React.CSSProperties} aria-label={`Use ${value} ink`} aria-pressed={color === value} onClick={() => onColor(value)} />)}<label className="custom-color" title="Custom ink colour"><span className="visually-hidden">Custom ink colour</span><input type="color" value={color} onChange={(event) => onColor(event.target.value)} /></label></div>
    <label className="drawing-range">Size <input aria-label="Brush size" type="range" min="2" max="32" value={size} onChange={(event) => onSize(Number(event.target.value))} /><output>{size}</output></label>
    <label className="drawing-range">Opacity <input aria-label="Brush opacity" type="range" min="10" max="100" value={Math.round(opacity * 100)} onChange={(event) => onOpacity(Number(event.target.value) / 100)} /><output>{Math.round(opacity * 100)}%</output></label>
    <div className="drawing-history"><button className="icon-button" aria-label="Undo drawing" title="Undo" disabled={!canUndo} onClick={onUndo}><Undo2 size={18} /></button><button className="icon-button" aria-label="Redo drawing" title="Redo" disabled={!canRedo} onClick={onRedo}><Redo2 size={18} /></button><button className="icon-button" aria-label="Clear page drawing" title="Clear page drawing" disabled={!hasStrokes} onClick={() => setClearing(true)}><Trash2 size={18} /></button></div>
    {clearing && hasStrokes && <p className="layer-note ask-first" role="alert">Clear everything drawn on this page?<button className="button quiet" onClick={() => setClearing(false)}>Keep drawing</button><button className="button quiet" onClick={() => { setClearing(false); onClear(); }}>Clear</button></p>}
    {/* Picture (the owner, 30 Nov 2026: "Input image"): a photo as a new layer, the Layers panel's Photo, one tap away. */}
    {onAddPhoto && <PhotoButton className="button quiet picture-button" label="Add picture" text="Picture" title="Add a picture to this page (a new layer)" onAddPhoto={onAddPhoto} onNote={setNote} />}
    {layers && onLayers && <button className={`button quiet layers-toggle ${layersOpen ? 'is-open' : ''}`} aria-label="Layers" aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}><Layers3 size={17} />Layers<ChevronDown size={15} aria-hidden="true" /></button>}
    {note && <p className="layer-note" role="alert">{note}</p>}
    {layers && onLayers && layersOpen && <LayersPanel layers={layers} onLayers={onLayers} onDelete={onDeleteLayer} onAddPhoto={onAddPhoto} />}
  </div>;
}

// Picks a picture and adds it as a photo layer (App addPhoto); a short message when it can't (onNote, '' when added).
function PhotoButton({ className, label, text, title, onAddPhoto, onNote }: { className: string; label: string; text: string; title?: string; onAddPhoto: (file: File) => Promise<string>; onNote: (note: string) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  async function add(file: File | undefined) {
    if (!file) return;
    setAdding(true); onNote('');
    try { onNote(await onAddPhoto(file)); } finally { setAdding(false); }
  }
  return <>
    <button className={className} aria-label={label} title={title} disabled={adding} onClick={() => picker.current?.click()}><ImagePlus size={16} />{adding ? 'Adding…' : text}</button>
    <input ref={picker} type="file" accept="image/*" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void add(file); }} />
  </>;
}

// One stroke as SVG, the same rules the exports use (lib/markup.ts): each segment's width from its brush (lib/brushes.ts)
// or the classic pen and pencil pressure rule; a soft, ragged or grainy brush gets its own small filter.
export function paintStroke(stroke: Stroke) {
  if (stroke.tool === 'note' && stroke.points[0]) return <g key={stroke.id} transform={`translate(${stroke.points[0].x},${stroke.points[0].y})`}><rect width="140" height="54" rx="6" fill="#fff3b0" stroke={stroke.color} /><text x="8" y="22" fontSize="12" fill="#232726">{(stroke.noteText || '').slice(0, 22)}</text></g>;
  const look = brushLook(stroke);
  const filter = look.blur || look.grain || look.ragged ? `brush-${stroke.id.replace(/[^\w-]/g, '')}` : '';
  const n = stroke.points.length - 1;
  const opacity = (stroke.tool === 'highlighter' ? stroke.opacity * 0.42 : stroke.opacity) * look.alpha;
  return <g key={stroke.id} data-tool={stroke.tool} data-pointer-type={stroke.pointerType || 'mouse'} opacity={opacity} style={{ mixBlendMode: stroke.tool === 'highlighter' || look.multiply ? 'multiply' : 'normal' }}>
    {filter && <BrushFilter id={filter} stroke={stroke} />}
    <g filter={filter ? `url(#${filter})` : undefined}>{stroke.points.slice(1).map((p, index) => { const previous = stroke.points[index]; const middleX = (previous.x + p.x) / 2; const middleY = (previous.y + p.y) / 2; const segWidth = brushWidth(stroke, previous, p, index, n) ?? strokeSegmentWidth(stroke, previous, p); return <path key={index} d={`M ${previous.x} ${previous.y} Q ${previous.x} ${previous.y} ${middleX} ${middleY} T ${p.x} ${p.y}`} fill="none" stroke={stroke.color} strokeWidth={segWidth} strokeLinecap="round" strokeLinejoin="round" />; })}</g>
  </g>;
}

// Watercolour: a wobbly, soft edge; airbrush: a soft spray; crayon: wax grain (holes where the paper shows).
function BrushFilter({ id, stroke }: { id: string; stroke: Stroke }) {
  const look = brushLook(stroke);
  const seed = [...stroke.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);
  return <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
    {look.ragged && <><feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves={2} seed={seed} result="wobble" /><feDisplacementMap in="SourceGraphic" in2="wobble" scale={Math.max(2, stroke.size * 0.7)} xChannelSelector="R" yChannelSelector="G" result="ragged" /></>}
    {look.blur > 0 && <feGaussianBlur in={look.ragged ? 'ragged' : 'SourceGraphic'} stdDeviation={look.blur} />}
    {look.grain && <><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={seed} result="grain" /><feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.8 1.45" result="paper" /><feComposite in="SourceGraphic" in2="paper" operator="in" /></>}
  </filter>;
}

// A little wave drawn with a brush, for the brush library.
function BrushSample({ tool, color }: { tool: Stroke['tool']; color: string }) {
  const points = Array.from({ length: 13 }, (_, i) => ({ x: 6 + i * 6, y: 16 - Math.sin(i / 2) * 8, pressure: 0.35 + 0.5 * Math.sin((i / 12) * Math.PI), t: i * (i < 6 ? 30 : 12) }));
  const stroke: Stroke = { id: `sample-${tool}`, tool, color, size: 4, opacity: 1, points, unit: 'page' };
  return <svg className="brush-sample" viewBox="0 0 84 32" aria-hidden="true">{paintStroke(stroke)}</svg>;
}

// Layers, Procreate-style (lib/layers.ts): top layer first, as in Procreate, and the Background last. Tap a name to draw
// on that layer (a hidden one is shown again), the eye hides or shows it, the arrows reorder it, double-click renames
// it. Under each: its opacity, and a fill colour for a plain layer. Add photo makes a picture its own layer.
function LayersPanel({ layers, onLayers, onDelete, onAddPhoto }: { layers: Layers; onLayers: (layers: Layers) => void; onDelete?: (id: string) => void; onAddPhoto?: (file: File) => Promise<string> }) {
  const list = [...layers.layers].reverse();
  const background = backgroundOf(layers);
  const urls = usePhotoUrls(photosOf(layers));
  const [note, setNote] = useState('');
  const [renaming, setRenaming] = useState(''); // the layer whose name is being typed (double-click), in place
  const [deleting, setDeleting] = useState(''); // Delete asks here first, never in the browser's own box
  const eye = (id: string, name: string, visible: boolean) => <button className="icon-button" aria-label={`${visible ? 'Hide' : 'Show'} ${name}`} aria-pressed={visible} title={visible ? 'Hide' : 'Show'} onClick={() => onLayers(toggleLayer(layers, id))}>{visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>;
  const opacity = (id: string, name: string, value: number) => <label className="layer-opacity"><span>Opacity</span><input type="range" min="0" max="100" aria-label={`${name} opacity`} value={Math.round(value * 100)} onChange={(event) => onLayers(setOpacity(layers, id, Number(event.target.value) / 100))} /><output>{Math.round(value * 100)}%</output></label>;
  // A colour that can be off (none): the chip turns it on (white, as in Procreate) or off; the swatch picks it.
  const colour = (chip: string, label: string, pick: string, value: string | undefined, set: (color: string | undefined) => void) => <span className="layer-colour"><button className="layer-chip" aria-label={label} aria-pressed={Boolean(value)} onClick={() => set(value ? undefined : '#ffffff')}>{chip}</button>{value && <input type="color" aria-label={pick} value={value} onChange={(event) => set(event.target.value)} />}</span>;
  return <div className="drawing-layers" aria-label="Layers">
    <ul>{list.map((layer, i) => <li key={layer.id} className={layer.id === layers.active ? 'active' : ''}>
      {eye(layer.id, layer.name, layer.visible)}
      {renaming === layer.id ? <input className="layer-name layer-rename" aria-label={`Rename ${layer.name}`} defaultValue={layer.name} autoFocus onFocus={(event) => event.currentTarget.select()} onBlur={(event) => { setRenaming(''); onLayers(renameLayer(layers, layer.id, event.currentTarget.value)); }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.stopPropagation(); event.currentTarget.value = layer.name; event.currentTarget.blur(); } }} />
        : <button className="layer-name" aria-label={`Draw on ${layer.name}`} aria-pressed={layer.id === layers.active} onClick={() => { const picked = setActive(layers, layer.id); onLayers(layer.visible ? picked : toggleLayer(picked, layer.id)); }} onDoubleClick={() => setRenaming(layer.id)}>{layer.photo && urls[layer.photo.id] && <img className="layer-thumb" src={urls[layer.photo.id]} alt="" />}<span>{layer.name}</span></button>}
      <button className="icon-button" aria-label={`Move ${layer.name} up`} title="Up" disabled={i === 0} onClick={() => onLayers(moveLayer(layers, layer.id, 1))}><ChevronUp size={16} /></button>
      <button className="icon-button" aria-label={`Move ${layer.name} down`} title="Down" disabled={i === list.length - 1} onClick={() => onLayers(moveLayer(layers, layer.id, -1))}><ChevronDown size={16} /></button>
      {onDelete && <button className="icon-button" aria-label={`Delete ${layer.name}`} title="Delete layer" disabled={list.length === 1} onClick={() => setDeleting(layer.id)}><Trash2 size={16} /></button>}
      {onDelete && deleting === layer.id && <p className="layer-note ask-first" role="alert">Delete {layer.name} and everything drawn on it?<button className="button quiet" onClick={() => setDeleting('')}>Keep layer</button><button className="button quiet" onClick={() => { setDeleting(''); onDelete(layer.id); }}>Delete layer</button></p>}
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
      {onAddPhoto && <PhotoButton className="button quiet add-layer" label="Add photo" text="Photo" onAddPhoto={onAddPhoto} onNote={setNote} />}
    </div>
    {note && <p className="layer-note" role="alert">{note}</p>}
  </div>;
}

// The drawing switches from Settings (lib/settings.ts) that the engine reads; left out, each is on.
export type DrawingSettings = Pick<DrawingEngineConfig, 'fingerDraws' | 'penOnlyAfterPen' | 'twoFingerMove' | 'twoFingerUndo' | 'pressure' | 'sideButtonErases'>;

// width and height: the page on screen (pixels); pageWidth and pageHeight: the same page at 100% (page units). Lines are
// kept in page units, so they stay on their spot of the page at every zoom (and the exports, which draw the page at
// 100%, put them where they were drawn). The brush size is on screen while drawing, like Procreate: zoom in to draw finer.
export function DrawingLayer({ width, height, pageWidth = width, pageHeight = height, tool, color, size, opacity, strokes, layers, onChange, onLayers, onPinchZoom, onTwoFingerPan, settings, onUndo }: {
  width: number; height: number; pageWidth?: number; pageHeight?: number; tool: DrawingTool; color: string; size: number; opacity: number; strokes: Stroke[]; layers?: Layers; onChange: (strokes: Stroke[]) => void;
  onLayers?: (layers: Layers) => void; // Pick's Delete took a picture off its layer
  onPinchZoom?: (scaleRatio: number) => void; onTwoFingerPan?: (dx: number, dy: number) => void; settings?: DrawingSettings; onUndo?: () => void;
}) {
  const [, setTick] = useState(0);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [noteAt, setNoteAt] = useState<StrokePoint | null>(null); // the sticky note tool: where its note box will put it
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
    return { width: pageWidth, height: pageHeight, tool, color, size: size / scale, hitRadius: 12 / scale, opacity, strokes: mine, onChange: (next: Stroke[]) => onChange(onActive(next)), onPinchZoom, onTwoFingerPan, onUndo, askNote: setNoteAt, ...settings };
  }
  function addNote(text: string) {
    const cfg = getConfig();
    const note = noteAt && noteStroke(noteAt, text, cfg);
    if (note) cfg.onChange([...cfg.strokes, note]);
    setNoteAt(null);
  }
  // Two fingers (pinch and pan) are the page's gesture now (usePinchZoom: live, then sharp); here they only stop a stroke.
  function down(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (hover) setHover(null);
    const res = handleDrawingPointerDown(engine.current, pointerInput(event, box), getConfig());
    if (res.prevented) event.preventDefault();
    if (res.captured) {
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    }
    setTick((t) => t + 1);
  }
  function move(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    // A pen above the page (S Pen's hover, Apple Pencil's hover): a ring shows where and how big it will draw.
    if (event.pointerType === 'pen' && event.buttons === 0 && tool !== 'select' && tool !== 'pick') setHover({ x: (event.clientX - box.left) * pageWidth / (box.width || 1), y: (event.clientY - box.top) * pageHeight / (box.height || 1) });
    else if (hover) setHover(null);
    const res = handleDrawingPointerMove(engine.current, pointerInput(event, box), getConfig());
    if (res.prevented) event.preventDefault();
    if (res.scroll) scrollPageBy(event.currentTarget, -res.scroll.dx, -res.scroll.dy); // since a pen was used, a finger moves the page
    setTick((t) => t + 1);
  }
  function up(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    handleDrawingPointerUp(engine.current, pointerInput(event, box), getConfig());
    setTick((t) => t + 1);
  }
  const { drafts, erased } = liveMarks(engine.current); // lines still being drawn (two fingers: two of them)
  // What's shown, Procreate-style (lib/layers.ts layerStack, the same list the exports paint): the Background, then each
  // visible layer bottom to top as one group at its opacity, with its fill, its photo fitted inside the page (in page
  // units, so it zooms with the page) and its strokes. Hidden layers aren't drawn.
  const shownLayers = layers ?? defaultLayers();
  const stack = layerStack(strokes, shownLayers);
  const urls = usePhotoUrls(photosOf(shownLayers));
  const paint = paintStroke;
  // The hover ring: the brush's width at a medium press, on screen (the eraser: its reach).
  const ring = tool === 'eraser' ? 12 / scale : (brushWidth({ tool: tool as Stroke['tool'], size: size / scale }, { x: 0, y: 0, pressure: 0.5, t: 0 }, { x: 4, y: 0, pressure: 0.5, t: 16 }, 4, 9) ?? size / scale) / 2;
  const draftOnTop = drafts.length > 0 && !stack.layers.some((layer) => layer.id === shownLayers.active); // drawing on a hidden layer
  return <><svg className={`drawing-layer tool-${tool}`} viewBox={`0 0 ${pageWidth} ${pageHeight}`} width={width} height={height} aria-label="Page drawing layer" onContextMenu={(event) => { if (tool !== 'select') event.preventDefault(); }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHover(null)}>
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
    {hover && tool !== 'select' && tool !== 'pick' && <circle className="brush-hover" cx={hover.x} cy={hover.y} r={Math.max(1.5 / scale, ring)} />}
  </svg>{tool === 'pick' && <Suspense fallback={null}><PickLayer width={width} height={height} pageWidth={pageWidth} pageHeight={pageHeight} strokes={strokes} layers={shownLayers} onChange={onChange} onLayers={onLayers} /></Suspense>}{noteAt && <NoteSheet onAdd={addNote} onCancel={() => setNoteAt(null)} />}</>;
}

// The sticky note's words, asked in PipReader's own small box: never the browser's prompt, which the Android app showed
// as "The page at reader.ghostchat.tech says" (30 Nov 2026). Over everything (a portal, so the zoomed page can't clip
// it), near the top so a phone's keyboard never covers it. Enter or Add adds; Escape, Cancel or a tap outside leave nothing.
function NoteSheet({ onAdd, onCancel }: { onAdd: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  const keep = (event: React.SyntheticEvent) => event.stopPropagation(); // the page under it never sees these taps
  return createPortal(<div className="note-sheet-scrim" onPointerDown={(event) => { keep(event); if (event.target === event.currentTarget) onCancel(); }} onPointerUp={keep} onMouseUp={keep} onClick={keep}>
    <form className="note-sheet" role="dialog" aria-modal="true" aria-labelledby="note-sheet-title" onSubmit={(event) => { event.preventDefault(); if (text.trim()) onAdd(text); }} onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Escape') { event.preventDefault(); onCancel(); } }}>
      <label id="note-sheet-title" htmlFor="note-sheet-text"><StickyNote size={16} />Sticky note</label>
      <input id="note-sheet-text" value={text} onChange={(event) => setText(event.target.value)} placeholder="Write a note" maxLength={200} enterKeyHint="done" autoComplete="off" autoFocus />
      <div className="note-sheet-actions"><button type="button" className="button quiet" onClick={onCancel}>Cancel</button><button type="submit" className="button aqua" disabled={!text.trim()}>Add</button></div>
    </form>
  </div>, document.body);
}
