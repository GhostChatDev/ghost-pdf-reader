import { Eraser, Highlighter, MousePointer2, Pen, Trash2, Undo2 } from 'lucide-react';
import type { AnnotationTool } from './AnnotationLayer';

type Props = {
  tool: AnnotationTool;
  color: string;
  size: number;
  canUndo: boolean;
  count: number;
  onTool: (tool: AnnotationTool) => void;
  onColor: (color: string) => void;
  onSize: (size: number) => void;
  onUndo: () => void;
  onClear: () => void;
};

const tools: { id: AnnotationTool; label: string; icon: typeof Pen }[] = [
  { id: 'select', label: 'Select text', icon: MousePointer2 },
  { id: 'pen', label: 'Draw with pen', icon: Pen },
  { id: 'highlighter', label: 'Use highlighter', icon: Highlighter },
  { id: 'eraser', label: 'Erase a stroke', icon: Eraser },
];

export default function AnnotationToolbar({ tool, color, size, canUndo, count, onTool, onColor, onSize, onUndo, onClear }: Props) {
  return <div className="annotation-toolbar" aria-label="Page annotation tools">
    <div className="annotation-tools">
      {tools.map(({ id, label, icon: Icon }) => <button key={id} className={`icon-button ${tool === id ? 'active' : ''}`} aria-label={label} aria-pressed={tool === id} title={label} onClick={() => onTool(id)}><Icon size={18} /></button>)}
    </div>
    <div className="annotation-colors" aria-label="Drawing colour">
      {['#172522', '#00a38f', '#ff5d73', '#ffcf45'].map((value) => <button key={value} className={`color-swatch ${color === value ? 'active' : ''}`} style={{ '--swatch': value } as React.CSSProperties} aria-label={`${value} drawing colour`} aria-pressed={color === value} title={`Colour ${value}`} onClick={() => { onColor(value); if (tool === 'select' || tool === 'eraser') onTool('pen'); }} />)}
    </div>
    <label className="stroke-size">Size<select value={size} onChange={(event) => onSize(Number(event.target.value))} aria-label="Stroke size"><option value={3}>Fine</option><option value={6}>Medium</option><option value={10}>Bold</option></select></label>
    <div className="annotation-history">
      <button className="icon-button" aria-label="Undo last stroke" title="Undo last stroke" disabled={!canUndo} onClick={onUndo}><Undo2 size={18} /></button>
      <button className="icon-button" aria-label="Clear page annotations" title="Clear this page's annotations" disabled={!count} onClick={onClear}><Trash2 size={18} /></button>
    </div>
    <span className="annotation-tip">{tool === 'select' ? 'Click text to highlight' : tool === 'eraser' ? 'Tap a stroke to erase' : 'Draw on the page'} · saved on this device</span>
  </div>;
}
