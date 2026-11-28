import { useRef, useState } from 'react';

export type AnnotationTool = 'select' | 'pen' | 'highlighter' | 'eraser';
export type Point = { x: number; y: number };
export type Stroke = { id: string; color: string; size: number; kind: 'pen' | 'highlighter'; points: Point[] };

type Props = {
  strokes: Stroke[];
  tool: AnnotationTool;
  color: string;
  size: number;
  onChange: (strokes: Stroke[]) => void;
};

export default function AnnotationLayer({ strokes, tool, color, size, onChange }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<Stroke | null>(null);

  function point(event: React.PointerEvent<SVGSVGElement>): Point {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * 1000, y: ((event.clientY - box.top) / box.height) * 1000 };
  }

  function start(event: React.PointerEvent<SVGSVGElement>) {
    if (tool !== 'pen' && tool !== 'highlighter') return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraft({ id: crypto.randomUUID(), color, size: tool === 'highlighter' ? size * 3 : size, kind: tool, points: [point(event)] });
  }

  function move(event: React.PointerEvent<SVGSVGElement>) {
    if (!draft) return;
    const next = point(event);
    const previous = draft.points[draft.points.length - 1];
    if (Math.hypot(next.x - previous.x, next.y - previous.y) < 1.5) return;
    setDraft({ ...draft, points: [...draft.points, next] });
  }

  function finish() {
    if (draft && draft.points.length > 1) onChange([...strokes, draft]);
    setDraft(null);
  }

  function remove(id: string, event: React.PointerEvent<SVGPathElement>) {
    if (tool !== 'eraser') return;
    event.stopPropagation();
    onChange(strokes.filter((stroke) => stroke.id !== id));
  }

  const visible = draft ? [...strokes, draft] : strokes;
  return <svg
    ref={svgRef}
    className={`annotation-layer tool-${tool}`}
    viewBox="0 0 1000 1000"
    preserveAspectRatio="none"
    aria-label={tool === 'select' ? 'Page annotations' : `${tool} drawing surface`}
    onPointerDown={start}
    onPointerMove={move}
    onPointerUp={finish}
    onPointerCancel={() => setDraft(null)}
  >
    {visible.map((stroke) => <path
      key={stroke.id}
      d={stroke.points.map((p, index) => `${index ? 'L' : 'M'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')}
      fill="none"
      stroke={stroke.color}
      strokeWidth={stroke.size}
      strokeOpacity={stroke.kind === 'highlighter' ? 0.38 : 0.95}
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
      className={`annotation-stroke ${tool === 'eraser' ? 'erasable' : ''}`}
      onPointerDown={(event) => remove(stroke.id, event)}
    />)}
  </svg>;
}
